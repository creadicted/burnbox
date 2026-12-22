// Package server exposes the laser over HTTP and serves the web UI.
package server

import (
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"path"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/konrad/burnbox/internal/gcode"
	"github.com/konrad/burnbox/internal/grbl"
)

//go:embed all:dist
var dist embed.FS

// Config is read from burnbox.json.
type Config struct {
	Listen     string  `json:"listen"`
	SerialPort string  `json:"serialPort"` // "auto", "/dev/ttyUSB0", ...
	Baud       int     `json:"baud"`
	Name       string  `json:"name"`       // display name of the laser, e.g. "Ortur R2 (10W)"; empty shows the port
	LaserWatts int     `json:"laserWatts"` // 10 or 20 (Ortur R2 model); 0 means 20
	BedWidth   float64 `json:"bedWidth"`   // mm work area; used when BedFromController is off
	BedHeight  float64 `json:"bedHeight"`
	// BedFromController takes the work area from GRBL $130/$131 when connected.
	BedFromController bool `json:"bedFromController"`
	// Origin is the corner where the machine's X0 Y0 is: front-left, front-right,
	// back-left or back-right. Machine coordinates grow into the bed from there.
	// The app itself always works with the front-left origin and converts at
	// the serial boundary.
	Origin   string       `json:"origin"`
	AutoHome bool         `json:"autoHome"` // home once after connecting (needs homing enabled, $22=1)
	UI       UIConfig     `json:"ui"`
	Camera   CameraConfig `json:"camera"`
	Frame    FrameConfig  `json:"frame"`
	// Device options (LightBurn "Basic Settings").
	AirAssistCmd    string          `json:"airAssistCmd"`    // M7 or M8 (default)
	WhitespaceSpeed float64         `json:"whitespaceSpeed"` // mm/min through blank raster runs, 0 = off
	FrameContinuous bool            `json:"frameContinuous"` // repeat the frame until stopped
	Checklist       ChecklistConfig `json:"checklist"`
	Finish          FinishConfig    `json:"finish"`
	// Preset is the active material, a copy of the entry of Presets named ActivePreset.
	Preset       gcode.Preset   `json:"preset"`
	Presets      []gcode.Preset `json:"presets"`
	ActivePreset string         `json:"activePreset"`
	SeedVersion  int            `json:"seedVersion"` // seeded materials already offered, see addNewSeeds
}

// UIConfig holds display and editing preferences of the web UI.
type UIConfig struct {
	SpeedUnit      string  `json:"speedUnit"`      // mm/min (diode), mm/s (CO2, galvo), in/min or in/s; the controller always gets mm/min
	LengthUnit     string  `json:"lengthUnit"`     // mm or in, for displayed sizes
	SnapObjects    bool    `json:"snapObjects"`    // snap to bed edges and objects
	SnapGrid       bool    `json:"snapGrid"`       // snap to grid lines
	NudgeCtrl      float64 `json:"nudgeCtrl"`      // mm per Ctrl+arrow key press
	NudgeArrow     float64 `json:"nudgeArrow"`     // mm per arrow key press
	NudgeShift     float64 `json:"nudgeShift"`     // mm per Shift+arrow key press
	CameraView     string  `json:"cameraView"`     // color or bw
	CameraRotate   bool    `json:"cameraRotate"`   // rotate the camera image 90 degrees
	GridContrast   string  `json:"gridContrast"`   // low, medium, high
	GridSpace      float64 `json:"gridSpace"`      // mm between grid lines
	GridSnap       float64 `json:"gridSnap"`       // mm: snap to grid lines within this distance, 0 = off
	ClickTolerance float64 `json:"clickTolerance"` // px: how far from an object a click still grabs it
	ObjectSnap     float64 `json:"objectSnap"`     // px: snap to bed edges and other objects within this distance, 0 = off
}

func (u UIConfig) validate() error {
	switch {
	case u.SpeedUnit != "mm/min" && u.SpeedUnit != "mm/s" && u.SpeedUnit != "in/min" && u.SpeedUnit != "in/s":
		return errors.New("speed unit must be mm/min, mm/s, in/min or in/s")
	case u.LengthUnit != "mm" && u.LengthUnit != "in":
		return errors.New("length unit must be mm or in")
	case u.CameraView != "color" && u.CameraView != "bw":
		return errors.New("camera view must be color or bw")
	case u.NudgeCtrl <= 0 || u.NudgeArrow <= 0 || u.NudgeShift <= 0 || u.NudgeCtrl > 100 || u.NudgeArrow > 100 || u.NudgeShift > 100:
		return errors.New("move increments must be above 0 and at most 100 mm")
	case u.GridContrast != "low" && u.GridContrast != "medium" && u.GridContrast != "high":
		return errors.New("grid contrast must be low, medium or high")
	case u.GridSpace < 1 || u.GridSpace > 100:
		return errors.New("grid space must be 1 to 100 mm")
	case u.GridSnap < 0 || u.GridSnap > u.GridSpace/2+0.001:
		return errors.New("grid snap must be between 0 and half the grid space")
	case u.ClickTolerance < 0 || u.ClickTolerance > 50 || u.ObjectSnap < 0 || u.ObjectSnap > 50:
		return errors.New("tolerances must be 0 to 50 px")
	}
	return nil
}

// ChecklistConfig is a list of things to confirm before a job starts.
type ChecklistConfig struct {
	Enabled bool     `json:"enabled"`
	Items   []string `json:"items"`
}

// FinishConfig sends the head to a bed position (front-left origin) after a job.
type FinishConfig struct {
	Enabled bool    `json:"enabled"`
	X       float64 `json:"x"`
	Y       float64 `json:"y"`
}

// frameLaps is how many times continuous framing traces the outline; Stop ends it sooner.
const frameLaps = 100

type FrameConfig struct {
	Power float64 `json:"power"` // percent; 0 moves the head with the laser off
	Speed float64 `json:"speed"` // mm/min
}

// DefaultConfig is the config of a fresh install. Call MigratePresets after
// loading a file on top of it.
func DefaultConfig() Config {
	return Config{
		Listen:            ":8080",
		SerialPort:        "", // empty until the setup flow picks one
		Baud:              115200,
		LaserWatts:        20,
		BedWidth:          300, // Ortur R2 20W: 300 × 190 mm (10W: 300 × 210)
		BedHeight:         190,
		BedFromController: true,
		Origin:            "front-left",
		UI:                UIConfig{SpeedUnit: "mm/min", LengthUnit: "mm", SnapObjects: true, SnapGrid: true, NudgeCtrl: 1, NudgeArrow: 5, NudgeShift: 20, CameraView: "color", GridContrast: "medium", GridSpace: 10, GridSnap: 2, ClickTolerance: 6, ObjectSnap: 8},
		Frame:             FrameConfig{Power: 1, Speed: 3000},
		AirAssistCmd:      "M8",
		Checklist:         ChecklistConfig{Items: []string{"Lid closed", "Air assist on", "Exhaust fan on", "Eye protection on"}},
		Preset:            SeedPresets()[0],
	}
}

// Job is the loaded design, kept in design coordinates; Offset moves it on the bed.
type Job struct {
	Name     string         `json:"name"`
	Source   string         `json:"source"` // design or gcode
	Design   *gcode.Design  `json:"design,omitempty"`
	Analysis gcode.Analysis `json:"analysis"`
	Offset   gcode.Point    `json:"offset"`
	// Ops are the operations the job is generated with: the material's, with
	// the changes made for this job only (design jobs).
	Ops *gcode.Ops `json:"ops,omitempty"`
	// Problem is set when the job cannot run, e.g. the material switches off
	// everything in it.
	Problem string `json:"problem,omitempty"`
	// Grid describes a generated test grid.
	Grid  *gcode.TestGrid `json:"grid,omitempty"`
	lines []string
	raw   *gcode.Design // the design with raster data, to regenerate from
	over  *gcode.Ops    // per-job changes of the operations
}

// Version is the running build's version, set by main.
var Version = "dev"

type Server struct {
	cfgPath string
	cfgMu   sync.Mutex
	cfg     Config
	m       *grbl.Machine
	cam     *camera
	drawMu  sync.Mutex // drawing files

	mu       sync.Mutex
	job      *Job
	watchers atomic.Int32 // browsers on the event stream
}

func New(cfg Config, cfgPath string, m *grbl.Machine) *Server {
	s := &Server{cfg: cfg, cfgPath: cfgPath, m: m, cam: newCamera(cfg.Camera)}
	go s.autoHome()
	return s
}

// autoHome homes once per connection when enabled. It waits until the
// controller has reported its settings, so it knows homing is switched on.
func (s *Server) autoHome() {
	ch, unsub := s.m.Subscribe()
	defer unsub()
	tried := false
	for st := range ch {
		if !st.Connected {
			tried = false
			continue
		}
		if tried || st.Homed || st.Program != nil && st.Program.Running || st.Settings["$22"] != "1" || st.Status == "Unknown" {
			continue
		}
		if !s.config().AutoHome {
			continue
		}
		tried = true
		if err := s.m.Start("home", "Home", []string{"$H"}); err != nil {
			log.Printf("auto home: %v", err)
		}
	}
}

func (s *Server) config() Config {
	s.cfgMu.Lock()
	defer s.cfgMu.Unlock()
	return s.cfg
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/version", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, map[string]string{"version": Version})
	})
	mux.HandleFunc("GET /api/config", s.getConfig)
	mux.HandleFunc("GET /api/state", func(w http.ResponseWriter, r *http.Request) { writeJSON(w, s.m.Snapshot()) })
	mux.HandleFunc("GET /api/events", s.events)
	mux.HandleFunc("GET /api/job", s.getJob)
	mux.HandleFunc("DELETE /api/job", s.clearJob)
	mux.HandleFunc("POST /api/job/design", s.postDesign)
	mux.HandleFunc("POST /api/job/gcode", s.postGcode)
	mux.HandleFunc("GET /api/job/gcode", s.getGcode)
	mux.HandleFunc("POST /api/job/offset", s.postOffset)
	mux.HandleFunc("POST /api/job/ops", s.postOps)
	mux.HandleFunc("GET /api/testgrid", s.getTestGrid)
	mux.HandleFunc("POST /api/testgrid", s.postTestGrid)
	mux.HandleFunc("POST /api/testgrid/refine", s.postTestGridRefine)
	mux.HandleFunc("POST /api/testgrid/custom", s.postTestGridCustom)
	mux.HandleFunc("GET /api/drawings", s.listDrawings)
	mux.HandleFunc("POST /api/drawings", s.postDrawing)
	mux.HandleFunc("GET /api/drawings/{id}", s.getDrawing)
	mux.HandleFunc("PUT /api/drawings/{id}", s.putDrawing)
	mux.HandleFunc("PATCH /api/drawings/{id}", s.patchDrawing)
	mux.HandleFunc("DELETE /api/drawings/{id}", s.deleteDrawing)
	mux.HandleFunc("GET /api/presets", s.getPresets)
	mux.HandleFunc("POST /api/presets", s.postPreset)
	mux.HandleFunc("DELETE /api/presets", s.deletePreset)
	mux.HandleFunc("POST /api/presets/active", s.postActivePreset)
	mux.HandleFunc("POST /api/setup/grbl", s.postGrbl)
	mux.HandleFunc("POST /api/frame", s.frame)
	mux.HandleFunc("POST /api/zone", s.zone)
	mux.HandleFunc("POST /api/start", s.start)
	mux.HandleFunc("POST /api/pause", s.simple(s.m.Pause))
	mux.HandleFunc("POST /api/resume", s.simple(s.m.Resume))
	mux.HandleFunc("POST /api/stop", s.simple(s.m.Stop))
	mux.HandleFunc("POST /api/home", s.program("home", "Home", "$H"))
	mux.HandleFunc("POST /api/unlock", s.program("unlock", "Unlock", "$X"))
	mux.HandleFunc("POST /api/jog", s.jog)
	mux.HandleFunc("POST /api/fire", s.fire)
	mux.HandleFunc("POST /api/fire/off", s.simple(s.m.FireOff))
	mux.HandleFunc("POST /api/jog/cancel", s.simple(s.m.JogCancel))
	mux.HandleFunc("GET /api/camera/stream", s.cameraStream)
	mux.HandleFunc("GET /api/camera/snapshot", s.cameraSnapshot)
	mux.HandleFunc("GET /api/setup/ports", s.setupPorts)
	mux.HandleFunc("POST /api/setup/connect", s.setupConnect)
	mux.HandleFunc("POST /api/setup/disconnect", s.setupDisconnect)
	mux.HandleFunc("POST /api/setup/camera", s.setupCamera)
	mux.HandleFunc("POST /api/setup", s.setupSave)

	ui, _ := fs.Sub(dist, "dist")
	files := http.FileServerFS(ui)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if _, err := fs.Stat(ui, strings.TrimPrefix(path.Clean(r.URL.Path), "/")); err != nil || r.URL.Path == "/" {
			r.URL.Path = "/" // single page app
			w.Header().Set("Cache-Control", "no-cache")
		}
		files.ServeHTTP(w, r)
	})
	return mux
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, code int, err error) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
}

// modelBed is the work area of the Ortur R2 variants.
func modelBed(watts int) (float64, float64) {
	if watts == 10 {
		return 300, 210
	}
	return 300, 190
}

func (s *Server) bed() (float64, float64) {
	cfg := s.config()
	w, h := cfg.BedWidth, cfg.BedHeight
	if !cfg.BedFromController {
		return w, h
	}
	if v, ok := s.m.Setting("$130"); ok && v > 0 {
		w = v
	}
	if v, ok := s.m.Setting("$131"); ok && v > 0 {
		h = v
	}
	return w, h
}

// toMachine converts a program from bed space (front-left origin) to the
// machine's own origin corner.
func (s *Server) toMachine(lines []string) []string {
	o := s.config().Origin
	w, h := s.bed()
	return gcode.Mirror(lines, strings.HasSuffix(o, "right"), strings.HasPrefix(o, "back"), w, h)
}

func (s *Server) preset() gcode.Preset {
	cfg := s.config()
	p := cfg.Preset
	p.AirAssistCmd = cfg.AirAssistCmd
	p.WhitespaceSpeed = cfg.WhitespaceSpeed
	if v, ok := s.m.Setting("$30"); ok && v > 0 {
		p.MaxS = v
	}
	return p
}

func (s *Server) getConfig(w http.ResponseWriter, r *http.Request) {
	bw, bh := s.bed()
	warnings := []string{}
	if v, ok := s.m.Setting("$32"); ok && v != 1 {
		warnings = append(warnings, "Laser mode ($32) is off on the controller. Run $32=1 before cutting.")
	}
	cfg := s.config()
	if cw, ok := s.m.Setting("$130"); ok {
		if ch, ok := s.m.Setting("$131"); ok {
			watts := 20
			if cfg.LaserWatts == 10 {
				watts = 10
			}
			if mw, mh := modelBed(watts); cw != mw || ch != mh {
				warnings = append(warnings, fmt.Sprintf("The controller reports a %.0f × %.0f mm work area, but the %d W laser has %.0f × %.0f mm. Check $130/$131 or the laser model in Setup.", cw, ch, watts, mw, mh))
			}
		}
	}
	writeJSON(w, map[string]any{
		"setUp":     cfg.SerialPort != "",
		"config":    cfg,
		"bedWidth":  bw,
		"bedHeight": bh,
		"preset":    s.preset(),
		"warnings":  warnings,
	})
}

func (s *Server) events(w http.ResponseWriter, r *http.Request) {
	fl, ok := w.(http.Flusher)
	if !ok {
		fail(w, 500, errors.New("streaming unsupported"))
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Accel-Buffering", "no")
	ch, unsub := s.m.Subscribe()
	defer unsub()
	s.m.SetWatchers(int(s.watchers.Add(1)))
	defer func() { s.m.SetWatchers(int(s.watchers.Add(-1))) }()
	send := func(st grbl.State) {
		b, _ := json.Marshal(st)
		fmt.Fprintf(w, "data: %s\n\n", b)
		fl.Flush()
	}
	send(s.m.Snapshot())
	ping := time.NewTicker(15 * time.Second)
	defer ping.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case st := <-ch:
			send(st)
		case <-ping.C:
			fmt.Fprint(w, ": ping\n\n")
			fl.Flush()
		}
	}
}

func (s *Server) getJob(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.job == nil {
		writeJSON(w, nil)
		return
	}
	writeJSON(w, s.job)
}

func (s *Server) clearJob(w http.ResponseWriter, r *http.Request) {
	if s.m.Busy() {
		fail(w, 409, errors.New("laser is busy"))
		return
	}
	s.mu.Lock()
	s.job = nil
	s.mu.Unlock()
	writeJSON(w, nil)
}

func (s *Server) setJob(w http.ResponseWriter, j *Job) {
	if j.Analysis.Bounds.Empty {
		fail(w, 400, errors.New("nothing to burn: the file has no moves with the laser on"))
		return
	}
	s.mu.Lock()
	if old := s.job; old != nil && old.Name == j.Name {
		j.Offset = old.Offset // re-uploading the same file keeps its place
	} else {
		// Start in the origin corner, shifted just enough that travel and
		// overscan stay on the bed.
		e := j.Analysis.Extent
		j.Offset = gcode.Point{X: max(0, -e.MinX), Y: max(0, -e.MinY)}
	}
	s.job = j
	s.mu.Unlock()
	writeJSON(w, j)
}

const maxUpload = 64 << 20

func (s *Server) postDesign(w http.ResponseWriter, r *http.Request) {
	var d gcode.Design
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxUpload)).Decode(&d); err != nil {
		fail(w, 400, err)
		return
	}
	raw := d
	if d.Raster != nil {
		rc := *d.Raster
		raw.Raster = &rc
		d.Raster.Data = nil // the UI keeps its own preview image
	}
	seq := d.Sequence() // paths in burn order, for the progress preview
	j := &Job{Name: d.Name, Source: "design", raw: &raw, Design: &seq}
	if err := s.generate(j); err != nil {
		fail(w, 400, err)
		return
	}
	s.setJob(w, j)
}

// generate (re)builds a design job's G-code and analysis with the active
// material and the job's own changes.
func (s *Server) generate(j *Job) error {
	p := s.preset()
	if j.over != nil {
		p = p.WithOps(*j.over)
	}
	ops := p.Ops()
	lines, err := gcode.Generate(*j.raw, p)
	if err != nil {
		return err
	}
	j.Ops, j.Problem, j.lines = &ops, "", lines
	j.Analysis = gcode.Analyze(lines, s.config().Preset.TravelSpeed)
	j.Analysis.Cuts = nil // the UI draws the design itself
	return nil
}

// regenJob regenerates a loaded design job after the material changed.
// resetOps drops the job's own changes. A job the new material cannot run is
// kept but flagged, so Frame and Start refuse it.
func (s *Server) regenJob(resetOps bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	j := s.job
	if j == nil || j.raw == nil {
		return
	}
	if resetOps {
		j.over = nil
	}
	if err := s.generate(j); err != nil {
		j.Problem = err.Error()
		ops := s.preset().Ops()
		j.Ops = &ops
	}
}

// postOps changes the operations for the loaded job only.
func (s *Server) postOps(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Cut, Score, Engrave *gcode.Op
		Reset               bool
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		fail(w, 400, err)
		return
	}
	if s.m.Busy() {
		fail(w, 409, errors.New("laser is busy"))
		return
	}
	s.mu.Lock()
	j := s.job
	if j == nil || j.raw == nil {
		s.mu.Unlock()
		fail(w, 400, errors.New("no design loaded: G-code files keep their own settings"))
		return
	}
	defer s.mu.Unlock()
	cur := s.preset().Ops()
	if j.over != nil {
		cur = *j.over
	}
	for _, c := range []struct {
		name string
		in   *gcode.Op
		dst  *gcode.Op
	}{{"cut", req.Cut, &cur.Cut}, {"engrave lines", req.Score, &cur.Score}, {"engrave image", req.Engrave, &cur.Engrave}} {
		if c.in == nil {
			continue
		}
		if err := validOp(c.name, *c.in); err != nil {
			fail(w, 400, err)
			return
		}
		*c.dst = *c.in
	}
	if req.Reset {
		j.over = nil
	} else {
		j.over = &cur
	}
	if err := s.generate(j); err != nil {
		fail(w, 400, err)
		return
	}
	writeJSON(w, j)
}

func (s *Server) getTestGrid(w http.ResponseWriter, r *http.Request) {
	g, err := gcode.NewTestGrid(r.URL.Query().Get("mode"), s.preset())
	if err != nil {
		fail(w, 400, err)
		return
	}
	writeJSON(w, g)
}

// postTestGridCustom previews a hand-made test without loading it.
func (s *Server) postTestGridCustom(w http.ResponseWriter, r *http.Request) {
	var sp gcode.CustomSpec
	if err := json.NewDecoder(r.Body).Decode(&sp); err != nil {
		fail(w, 400, err)
		return
	}
	g, err := gcode.NewCustomGrid(sp)
	if err != nil {
		fail(w, 400, err)
		return
	}
	writeJSON(w, g)
}

// loadGrid makes a test grid the job with its lower-left corner at origin
// (bed coordinates), so Frame, Start and Stop work as for any job.
func (s *Server) loadGrid(g gcode.TestGrid, origin gcode.Point, first bool) (*Job, error) {
	lines, squares, labels := g.GenerateMarked(s.preset())
	g.Progress, g.LabelsDone = squares, labels
	name := "Test grid (" + g.Mode + ")"
	if g.Round > 1 {
		name = fmt.Sprintf("Test grid (%s, round %d)", g.Mode, g.Round)
	}
	j := &Job{Name: name, Source: "testgrid", Grid: &g, lines: lines, Analysis: gcode.Analyze(lines, s.config().Preset.TravelSpeed)}
	gw, gh := g.Size()
	bw, bh := s.bed()
	if gw > bw || gh > bh {
		return nil, fmt.Errorf("the %s test grid is %.0f × %.0f mm, larger than the %.0f × %.0f mm bed", g.Mode, gw, gh, bw, bh)
	}
	e := j.Analysis.Extent
	origin.X = min(max(origin.X, -e.MinX), bw-max(gw, e.MaxX))
	origin.Y = min(max(origin.Y, -e.MinY), bh-max(gh, e.MaxY))
	if first { // a row of boards wraps back to the X of the first board
		j.Grid.RowX = origin.X
	}
	s.mu.Lock()
	j.Offset = origin
	s.job = j
	s.mu.Unlock()
	return j, nil
}

// nextGridOrigin is where a board of w × h mm goes after the test grid job
// prev: right of it, or on a new row behind it when the row is full.
func (s *Server) nextGridOrigin(prev *Job, w, h float64) (gcode.Point, error) {
	bw, bh := s.bed()
	o := gcode.Point{X: prev.Offset.X + prev.Grid.Width + gcode.BoardGap, Y: prev.Offset.Y}
	if o.X+w > bw {
		o = gcode.Point{X: prev.Grid.RowX, Y: prev.Offset.Y + max(prev.Grid.Height, h) + gcode.BoardGap}
	}
	if o.X+w > bw || o.Y+h > bh {
		return o, fmt.Errorf("no room left on the bed for another %.0f × %.0f mm grid: move the first board or clear the bed", w, h)
	}
	return o, nil
}

// postTestGrid starts a test session: the first round, centred on the material.
// With Next it goes after the boards of the session on the bed.
func (s *Server) postTestGrid(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Mode   string
		Custom *gcode.CustomSpec               // a hand-made test instead of Mode
		Label  *struct{ Power, Speed float64 } // how the labels are burned (% and mm/min); nil or 0 for the defaults
		Origin gcode.Point
		Next   bool // place it after the current test grid instead of at Origin, so earlier boards are not burned over
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		fail(w, 400, err)
		return
	}
	if s.m.Busy() {
		fail(w, 409, errors.New("laser is busy"))
		return
	}
	var g gcode.TestGrid
	var err error
	if req.Custom != nil {
		g, err = gcode.NewCustomGrid(*req.Custom)
	} else {
		g, err = gcode.NewTestGrid(req.Mode, s.preset())
	}
	if err != nil {
		fail(w, 400, err)
		return
	}
	if req.Label != nil {
		if g, err = g.WithLabels(req.Label.Power, req.Label.Speed); err != nil {
			fail(w, 400, err)
			return
		}
	}
	origin, first := req.Origin, true
	s.mu.Lock()
	prev := s.job
	s.mu.Unlock()
	if req.Next && prev != nil && prev.Grid != nil {
		o, err := s.nextGridOrigin(prev, g.Width, g.Height)
		if err != nil {
			fail(w, 400, err)
			return
		}
		g.RowX = prev.Grid.RowX
		origin, first = o, false
	}
	j, err := s.loadGrid(g, origin, first)
	if err != nil {
		fail(w, 400, err)
		return
	}
	writeJSON(w, j)
}

// postTestGridRefine builds the next round around a square of the current
// test grid: finer steps (or a shifted range at an edge), placed right of the
// last board, or on a new row behind it when the row is full.
func (s *Server) postTestGridRefine(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Section int
		Square  int
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		fail(w, 400, err)
		return
	}
	if s.m.Busy() {
		fail(w, 409, errors.New("laser is busy"))
		return
	}
	s.mu.Lock()
	prev := s.job
	s.mu.Unlock()
	if prev == nil || prev.Grid == nil {
		fail(w, 400, errors.New("no test grid to refine: burn a first round"))
		return
	}
	g, err := prev.Grid.Next(req.Section, req.Square)
	if err != nil {
		fail(w, 400, err)
		return
	}
	o, err := s.nextGridOrigin(prev, g.Width, g.Height)
	if err != nil {
		fail(w, 400, err)
		return
	}
	g.RowX = prev.Grid.RowX
	j, err := s.loadGrid(g, o, false)
	if err != nil {
		fail(w, 400, err)
		return
	}
	writeJSON(w, j)
}

func (s *Server) postGcode(w http.ResponseWriter, r *http.Request) {
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxUpload))
	if err != nil {
		fail(w, 400, err)
		return
	}
	lines := gcode.Clean(string(b))
	name := r.URL.Query().Get("name")
	if name == "" {
		name = "upload.gcode"
	}
	j := &Job{Name: name, Source: "gcode", lines: lines, Analysis: gcode.Analyze(lines, s.config().Preset.TravelSpeed)}
	s.setJob(w, j)
}

func (s *Server) getGcode(w http.ResponseWriter, r *http.Request) {
	lines, _, err := s.placedJob()
	if err != nil {
		fail(w, 400, err)
		return
	}
	w.Header().Set("Content-Type", "text/plain")
	w.Header().Set("Content-Disposition", `attachment; filename="burnbox.gcode"`)
	io.WriteString(w, strings.Join(lines, "\n")+"\n")
}

func (s *Server) postOffset(w http.ResponseWriter, r *http.Request) {
	var p gcode.Point
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		fail(w, 400, err)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.job == nil {
		fail(w, 400, errors.New("no job loaded"))
		return
	}
	if s.m.Busy() {
		fail(w, 409, errors.New("laser is busy"))
		return
	}
	s.job.Offset = p
	writeJSON(w, s.job)
}

// placedJob returns the job's G-code moved to its offset, after checking it fits the bed.
func (s *Server) placedJob() ([]string, gcode.Bounds, error) {
	s.mu.Lock()
	j := s.job
	s.mu.Unlock()
	if j == nil {
		return nil, gcode.Bounds{}, errors.New("no job loaded")
	}
	if j.Problem != "" {
		return nil, gcode.Bounds{}, errors.New(j.Problem)
	}
	b := j.Analysis.Bounds.Shift(j.Offset)
	e := j.Analysis.Extent.Shift(j.Offset) // includes travel and raster overscan
	bw, bh := s.bed()
	const eps = 0.001
	if e.MinX < -eps || e.MinY < -eps || e.MaxX > bw+eps || e.MaxY > bh+eps {
		return nil, b, fmt.Errorf("job does not fit on the bed (%.0f × %.0f mm, travel and overscan included): move it inside", bw, bh)
	}
	return gcode.Translate(j.lines, j.Offset), b, nil
}

func (s *Server) frame(w http.ResponseWriter, r *http.Request) {
	if err := s.requireHomed(); err != nil {
		fail(w, 409, err)
		return
	}
	_, b, err := s.placedJob()
	if err != nil {
		fail(w, 400, err)
		return
	}
	s.run(w, "frame", "Frame", s.toMachine(s.traceRect(b.MinX, b.MinY, b.MaxX, b.MaxY)))
}

// zone traces a user-drawn rectangle with the frame settings so the operator
// can see where on the material the work area is. Refused if it leaves the bed.
func (s *Server) zone(w http.ResponseWriter, r *http.Request) {
	if err := s.requireHomed(); err != nil {
		fail(w, 409, err)
		return
	}
	var z struct{ X, Y, W, H float64 }
	if err := json.NewDecoder(r.Body).Decode(&z); err != nil {
		fail(w, 400, err)
		return
	}
	bw, bh := s.bed()
	const eps = 0.001
	if z.W <= 0 || z.H <= 0 || z.X < -eps || z.Y < -eps || z.X+z.W > bw+eps || z.Y+z.H > bh+eps {
		fail(w, 400, fmt.Errorf("zone must be inside the bed (%.0f × %.0f mm)", bw, bh))
		return
	}
	s.run(w, "frame", "Zone", s.toMachine(s.traceRect(z.X, z.Y, z.X+z.W, z.Y+z.H)))
}

// requireHomed refuses moves in absolute bed coordinates until the laser has
// been homed, otherwise they run relative to wherever the head happens to be.
// Without homing enabled in the controller ($22) there is nothing to wait for.
func (s *Server) requireHomed() error {
	st := s.m.Snapshot()
	if st.Connected && !st.Homed && st.Settings["$22"] == "1" {
		return errors.New("home the laser first: the head position is unknown")
	}
	return nil
}

func (s *Server) traceRect(minX, minY, maxX, maxY float64) []string {
	f := s.config().Frame
	pr := s.preset()
	n := gcode.Num
	pts := [][2]float64{{minX, minY}, {maxX, minY}, {maxX, maxY}, {minX, maxY}, {minX, minY}}
	laps := 1
	if s.config().FrameContinuous {
		laps = frameLaps
	}
	lines := []string{"G21", "G90", "M5", "G0 X" + n(minX) + " Y" + n(minY)}
	move := "G0"
	if f.Power > 0 {
		// Dynamic power (M4): the laser is only on while the head moves, so it
		// can never sit still firing (the controller raises a fire alert for that).
		lines = append(lines, "G1 F"+n(f.Speed), "M4 S"+n(f.Power/100*pr.MaxS))
		move = "G1"
	}
	for range laps {
		for _, p := range pts[1:] {
			lines = append(lines, move+" X"+n(p[0])+" Y"+n(p[1]))
		}
	}
	return append(lines, "M5", "S0")
}

func (s *Server) start(w http.ResponseWriter, r *http.Request) {
	if err := s.requireHomed(); err != nil {
		fail(w, 409, err)
		return
	}
	lines, _, err := s.placedJob()
	if err != nil {
		fail(w, 400, err)
		return
	}
	s.mu.Lock()
	name := s.job.Name
	s.mu.Unlock()
	if f := s.config().Finish; f.Enabled {
		bw, bh := s.bed()
		if f.X < 0 || f.Y < 0 || f.X > bw || f.Y > bh {
			fail(w, 400, fmt.Errorf("finish position %.0f, %.0f is outside the bed (%.0f × %.0f mm)", f.X, f.Y, bw, bh))
			return
		}
		lines = append(append([]string{}, lines...), "M5", "G90", "G0 X"+gcode.Num(f.X)+" Y"+gcode.Num(f.Y))
	}
	s.run(w, "job", name, s.toMachine(lines))
}

func (s *Server) run(w http.ResponseWriter, kind, name string, lines []string) {
	if err := s.m.Start(kind, name, lines); err != nil {
		fail(w, 409, err)
		return
	}
	writeJSON(w, s.m.Snapshot())
}

func (s *Server) program(kind, name string, lines ...string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) { s.run(w, kind, name, lines) }
}

func (s *Server) simple(f func() error) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := f(); err != nil {
			fail(w, 409, err)
			return
		}
		writeJSON(w, s.m.Snapshot())
	}
}

// maxFirePercent caps the Fire button: enough to see the dot on the
// material, far below what marks it.
const maxFirePercent = 10

// fire switches the laser on at a low power without moving. It switches itself
// off unless the UI keeps calling it, see grbl.Machine.Fire.
func (s *Server) fire(w http.ResponseWriter, r *http.Request) {
	var req struct{ Power float64 } // percent of full power
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		fail(w, 400, err)
		return
	}
	if req.Power <= 0 || req.Power > maxFirePercent {
		fail(w, 400, fmt.Errorf("fire power must be above 0 and at most %d %%", maxFirePercent))
		return
	}
	if err := s.m.Fire(req.Power / 100); err != nil {
		fail(w, 409, err)
		return
	}
	writeJSON(w, s.m.Snapshot())
}

func (s *Server) jog(w http.ResponseWriter, r *http.Request) {
	var req struct {
		DX, DY float64
		Feed   float64
		X, Y   *float64 // absolute target instead of a step
		// Continuous heads for the bed edge in the direction of DX/DY (their
		// sign) until jog/cancel is called.
		Continuous bool
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		fail(w, 400, err)
		return
	}
	if req.Feed <= 0 {
		req.Feed = 3000
	}
	n := gcode.Num
	o := s.config().Origin
	fx, fy := strings.HasSuffix(o, "right"), strings.HasPrefix(o, "back")
	bw, bh := s.bed()
	if req.X != nil && req.Y != nil && (*req.X < 0 || *req.X > bw || *req.Y < 0 || *req.Y > bh) {
		fail(w, 400, fmt.Errorf("position must be inside the bed (%.0f × %.0f mm)", bw, bh))
		return
	}
	if req.Continuous {
		// Heading for the edge keeps the jog inside the soft limits.
		var cmd string
		for _, a := range []struct {
			name string
			d, e float64
			flip bool
		}{{"X", req.DX, bw, fx}, {"Y", req.DY, bh, fy}} {
			if a.d == 0 {
				continue
			}
			target := 0.0
			if a.d > 0 {
				target = a.e
			}
			if a.flip {
				target = a.e - target
			}
			cmd += " " + a.name + n(target)
		}
		if cmd == "" {
			fail(w, 400, errors.New("no direction"))
			return
		}
		s.run(w, "jog", "Jog", []string{"$J=G90 G21" + cmd + " F" + n(req.Feed)})
		return
	}
	if fx {
		req.DX = -req.DX
		if req.X != nil {
			*req.X = bw - *req.X
		}
	}
	if fy {
		req.DY = -req.DY
		if req.Y != nil {
			*req.Y = bh - *req.Y
		}
	}
	var cmd string
	if req.X != nil && req.Y != nil {
		cmd = "$J=G90 G21 X" + n(*req.X) + " Y" + n(*req.Y) + " F" + n(req.Feed)
	} else {
		cmd = "$J=G91 G21 X" + n(req.DX) + " Y" + n(req.DY) + " F" + n(req.Feed)
	}
	s.run(w, "jog", "Jog", []string{cmd})
}
