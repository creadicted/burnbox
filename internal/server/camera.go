package server

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"log"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// CameraConfig selects where the live picture comes from.
type CameraConfig struct {
	Device string `json:"device,omitempty"` // V4L2 device such as /dev/video0, streamed through ffmpeg
	URL    string `json:"url,omitempty"`    // or any stream/page URL the browser can show directly
	Width  int    `json:"width,omitempty"`
	Height int    `json:"height,omitempty"`
	FPS    int    `json:"fps,omitempty"`
	// Calibrations are the saved profiles; ActiveCalibration is the ID of the one in use. Calibration is
	// the active profile's calibration, derived on every save and load so the UI can read it directly.
	Calibrations      []CalibrationProfile `json:"calibrations,omitempty"`
	ActiveCalibration string               `json:"activeCalibration,omitempty"`
	Calibration       *CameraCalibration   `json:"calibration,omitempty"`
}

const maxCalibrationProfiles = 20

// CalibrationProfile is one named calibration, so older ones are kept when a new one is made.
type CalibrationProfile struct {
	ID          string            `json:"id"`
	Name        string            `json:"name"`
	Source      string            `json:"source,omitempty"` // camera device or URL it was made for
	Saved       string            `json:"saved,omitempty"`  // RFC 3339 time of the last save
	Calibration CameraCalibration `json:"calibration"`
}

// Source names what the camera is: the device path or the URL.
func (c CameraConfig) Source() string {
	if c.Device != "" {
		return c.Device
	}
	return c.URL
}

// MigrateCalibration turns a calibration saved before profiles existed into the first profile.
func (c *CameraConfig) MigrateCalibration() {
	if len(c.Calibrations) == 0 && c.Calibration != nil {
		c.Calibrations = []CalibrationProfile{{ID: "default", Name: "Calibration", Source: c.Source(), Calibration: *c.Calibration}}
		c.ActiveCalibration = "default"
	}
	c.deriveCalibration()
}

// deriveCalibration sets Calibration from the active profile (nil when none is active).
func (c *CameraConfig) deriveCalibration() {
	c.Calibration = nil
	for _, p := range c.Calibrations {
		if p.ID == c.ActiveCalibration {
			cal := p.Calibration
			c.Calibration = &cal
		}
	}
}

func (c CameraConfig) validateCalibrations() error {
	if len(c.Calibrations) > maxCalibrationProfiles {
		return fmt.Errorf("at most %d calibration profiles", maxCalibrationProfiles)
	}
	seen := map[string]bool{}
	for i := range c.Calibrations {
		p := &c.Calibrations[i]
		p.Name = strings.TrimSpace(p.Name)
		switch {
		case p.ID == "" || len(p.ID) > 64 || seen[p.ID]:
			return errors.New("calibration profiles need unique IDs")
		case p.Name == "" || len(p.Name) > 60:
			return errors.New("calibration profile names must be 1 to 60 characters")
		}
		seen[p.ID] = true
		if err := p.Calibration.validate(); err != nil {
			return err
		}
	}
	if c.ActiveCalibration != "" && !seen[c.ActiveCalibration] {
		return errors.New("the active calibration profile does not exist")
	}
	return nil
}

// CameraCalibration is stored as the UI computed it (see ui/src/lib/calibration.ts).
type CameraCalibration struct {
	Size [2]float64 `json:"size"` // camera frame the points were picked on, px
	H    []float64  `json:"H"`    // 3x3 homography, row-major
	K1   float64    `json:"k1"`
	K2   float64    `json:"k2"`
	RMS  float64    `json:"rms"` // fit error, mm
	// What the fit came from, so the calibration can be opened and edited again.
	Grid   *CalibrationGrid `json:"grid,omitempty"`
	Points []CalibrationDot `json:"points,omitempty"`
}

// CalibrationGrid describes the printed mat the points belong to.
type CalibrationGrid struct {
	Cols    int     `json:"cols"`
	Rows    int     `json:"rows"`
	Pitch   float64 `json:"pitch"`   // mm between dots
	OriginX float64 `json:"originX"` // bed position of the lower-left dot, mm
	OriginY float64 `json:"originY"`
	Dot     float64 `json:"dot"` // dot width, mm
}

// CalibrationDot is one picked dot: its place on the mat and where it is in the camera frame.
type CalibrationDot struct {
	I int     `json:"i"`
	J int     `json:"j"`
	X float64 `json:"x"` // camera pixels
	Y float64 `json:"y"`
}

func (c *CameraCalibration) validate() error {
	if c == nil {
		return nil
	}
	if len(c.H) != 9 || c.Size[0] <= 0 || c.Size[1] <= 0 {
		return errors.New("camera calibration is incomplete")
	}
	for _, v := range append([]float64{c.K1, c.K2, c.RMS}, c.H...) {
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return errors.New("camera calibration has invalid numbers")
		}
	}
	if g := c.Grid; g != nil {
		if g.Cols < 2 || g.Rows < 2 || g.Cols > 100 || g.Rows > 100 || g.Pitch <= 0 || g.Pitch > 100 || g.Dot < 0 || g.Dot > 100 {
			return errors.New("camera calibration mat is out of range")
		}
		for _, v := range []float64{g.OriginX, g.OriginY} {
			if math.IsNaN(v) || math.IsInf(v, 0) {
				return errors.New("camera calibration mat has invalid numbers")
			}
		}
		if len(c.Points) > g.Cols*g.Rows {
			return errors.New("camera calibration has more points than the mat has dots")
		}
		for _, p := range c.Points {
			if p.I < 0 || p.I >= g.Cols || p.J < 0 || p.J >= g.Rows || math.IsNaN(p.X) || math.IsNaN(p.Y) || math.IsInf(p.X, 0) || math.IsInf(p.Y, 0) {
				return errors.New("camera calibration has an invalid point")
			}
		}
	} else if len(c.Points) > 0 {
		return errors.New("camera calibration points need the mat description")
	}
	return nil
}

type CameraDevice struct {
	Path string `json:"path"`
	Name string `json:"name"`
	USB  bool   `json:"usb"`
	// Internal marks the SoC's own codec/ISP nodes (Raspberry Pi), which are not cameras.
	Internal bool `json:"internal"`
}

var internalPrefixes = []string{"bcm2835-", "rpi-hevc-dec", "pispbe", "rp1-"}

func isInternalVideo(name string) bool {
	for _, p := range internalPrefixes {
		if strings.HasPrefix(name, p) {
			return true
		}
	}
	return false
}

func rank(d CameraDevice) int {
	switch {
	case d.Internal:
		return 2
	case d.USB:
		return 0
	}
	return 1
}

// CameraDevices lists V4L2 capture devices, USB cameras first, internal nodes last.
func CameraDevices() []CameraDevice {
	paths, _ := filepath.Glob("/dev/video*")
	var out []CameraDevice
	for _, p := range paths {
		base := filepath.Base(p)
		sys := "/sys/class/video4linux/" + base
		name, _ := os.ReadFile(sys + "/name")
		dev, _ := filepath.EvalSymlinks(sys + "/device")
		// Skip the second node most UVC cameras expose for metadata only.
		if idx, err := os.ReadFile(sys + "/index"); err == nil && strings.TrimSpace(string(idx)) != "0" {
			continue
		}
		n := strings.TrimSpace(string(name))
		out = append(out, CameraDevice{Path: p, Name: n, USB: strings.Contains(dev, "usb"), Internal: isInternalVideo(n)})
	}
	sort.SliceStable(out, func(i, j int) bool { return rank(out[i]) < rank(out[j]) })
	return out
}

// camera runs one ffmpeg process per device and fans its JPEG frames out to
// every viewer. ffmpeg stops a few seconds after the last viewer leaves.
type camera struct {
	mu      sync.Mutex
	cfg     CameraConfig
	viewers map[chan []byte]struct{}
	stop    context.CancelFunc
	done    chan struct{} // closed when the latest capture has exited
	last    []byte
	err     error
	runFn   func(ctx context.Context, cfg CameraConfig) // the capture itself; replaced in tests
}

func newCamera(cfg CameraConfig) *camera {
	c := &camera{cfg: cfg, viewers: map[chan []byte]struct{}{}}
	c.runFn = c.run
	return c
}

// start launches a capture with cfg and must be called with c.mu held. The new capture waits until the previous one
// has exited, so the camera device is free again (ffmpeg needs a moment to release it); it runs without c.mu.
func (c *camera) start(cfg CameraConfig) {
	ctx, cancel := context.WithCancel(context.Background())
	prev, done := c.done, make(chan struct{})
	c.stop, c.done = cancel, done
	go func() {
		defer close(done)
		if prev != nil {
			<-prev
		}
		if ctx.Err() != nil {
			return // stopped again while waiting
		}
		c.runFn(ctx, cfg)
	}()
}

// configure applies a new camera configuration. ffmpeg only restarts when what it captures changed (device, size,
// frame rate): saving anything else, such as a calibration, must not cut the live picture. When it does restart and
// someone is watching, the stream resumes on its own with the new settings.
func (c *camera) configure(cfg CameraConfig) {
	c.mu.Lock()
	defer c.mu.Unlock()
	same := c.cfg.Device == cfg.Device && c.cfg.Width == cfg.Width && c.cfg.Height == cfg.Height && c.cfg.FPS == cfg.FPS
	c.cfg = cfg
	if same || c.stop == nil {
		return
	}
	c.stop()
	c.stop = nil
	if len(c.viewers) > 0 && cfg.Device != "" {
		c.start(cfg)
	}
}

func (c *camera) subscribe() (chan []byte, func(), error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.cfg.Device == "" {
		return nil, nil, errors.New("no camera device configured")
	}
	ch := make(chan []byte, 2)
	c.viewers[ch] = struct{}{}
	if c.stop == nil {
		c.start(c.cfg)
	}
	return ch, func() {
		c.mu.Lock()
		delete(c.viewers, ch)
		c.mu.Unlock()
		time.AfterFunc(5*time.Second, func() {
			c.mu.Lock()
			defer c.mu.Unlock()
			if len(c.viewers) == 0 && c.stop != nil {
				c.stop()
				c.stop = nil
			}
		})
	}, nil
}

func (c *camera) run(ctx context.Context, cfg CameraConfig) {
	ff, err := exec.LookPath("ffmpeg")
	if err != nil {
		c.fail(errors.New("ffmpeg is not installed (sudo apt install ffmpeg)"))
		return
	}
	args := []string{"-hide_banner", "-loglevel", "error", "-f", "v4l2", "-input_format", "mjpeg"}
	if cfg.Width > 0 && cfg.Height > 0 {
		args = append(args, "-video_size", fmt.Sprintf("%dx%d", cfg.Width, cfg.Height))
	}
	if cfg.FPS > 0 {
		args = append(args, "-framerate", fmt.Sprint(cfg.FPS))
	}
	// Copy MJPEG straight through when the camera delivers it; otherwise
	// re-encode. Either way frames arrive as concatenated JPEGs.
	args = append(args, "-i", cfg.Device, "-c:v", "mjpeg", "-q:v", "5", "-f", "image2pipe", "-")
	cmd := exec.CommandContext(ctx, ff, args...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.StdoutPipe()
	if err != nil {
		c.fail(err)
		return
	}
	if err := cmd.Start(); err != nil {
		c.fail(err)
		return
	}
	r := bufio.NewReaderSize(out, 1<<20)
	var frame []byte
	for {
		b, err := r.ReadByte()
		if err != nil {
			break
		}
		frame = append(frame, b)
		n := len(frame)
		if n >= 2 && frame[n-2] == 0xFF && b == 0xD9 { // end of image
			if len(frame) > 2 && frame[0] == 0xFF && frame[1] == 0xD8 {
				c.publish(frame)
			}
			frame = nil
		}
	}
	cmd.Wait()
	if ctx.Err() == nil {
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = "camera stream ended"
		}
		log.Printf("camera: %s", msg)
		c.fail(errors.New(msg))
	}
}

func (c *camera) publish(f []byte) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.last, c.err = f, nil
	for ch := range c.viewers {
		select {
		case ch <- f:
		default: // slow viewer: drop the frame
		}
	}
}

func (c *camera) fail(err error) {
	c.mu.Lock()
	c.err = err
	c.stop = nil
	viewers := c.viewers
	c.viewers = map[chan []byte]struct{}{}
	c.mu.Unlock()
	for ch := range viewers {
		close(ch)
	}
}

const boundary = "burnboxframe"

func (s *Server) cameraStream(w http.ResponseWriter, r *http.Request) {
	ch, unsub, err := s.cam.subscribe()
	if err != nil {
		fail(w, 404, err)
		return
	}
	defer unsub()
	w.Header().Set("Content-Type", "multipart/x-mixed-replace; boundary="+boundary)
	w.Header().Set("Cache-Control", "no-cache")
	fl, _ := w.(http.Flusher)
	for {
		select {
		case <-r.Context().Done():
			return
		case f, ok := <-ch:
			if !ok {
				return
			}
			fmt.Fprintf(w, "--%s\r\nContent-Type: image/jpeg\r\nContent-Length: %d\r\n\r\n", boundary, len(f))
			w.Write(f)
			io := "\r\n"
			w.Write([]byte(io))
			if fl != nil {
				fl.Flush()
			}
		}
	}
}

func (s *Server) cameraSnapshot(w http.ResponseWriter, r *http.Request) {
	ch, unsub, err := s.cam.subscribe()
	if err != nil {
		fail(w, 404, err)
		return
	}
	defer unsub()
	select {
	case f, ok := <-ch:
		if !ok {
			s.cam.mu.Lock()
			err := s.cam.err
			s.cam.mu.Unlock()
			if err == nil {
				err = errors.New("camera stopped")
			}
			fail(w, 502, err)
			return
		}
		w.Header().Set("Content-Type", "image/jpeg")
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(f)
	case <-time.After(8 * time.Second):
		fail(w, 504, errors.New("camera sent no picture"))
	}
}
