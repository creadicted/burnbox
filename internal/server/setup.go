package server

import (
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"strings"

	"github.com/konrad/burnbox/internal/grbl"
)

// The setup flow: list ports → connect (the machine reads $I and $$) →
// review what the controller reports → pick a camera → save.

func (s *Server) setupPorts(w http.ResponseWriter, r *http.Request) {
	ports, err := grbl.Ports()
	if err != nil {
		fail(w, 500, err)
		return
	}
	if ports == nil {
		ports = []grbl.PortInfo{}
	}
	writeJSON(w, map[string]any{"ports": ports, "cameras": nonNil(CameraDevices())})
}

func nonNil(c []CameraDevice) []CameraDevice {
	if c == nil {
		return []CameraDevice{}
	}
	return c
}

// setupConnect switches the machine to a port without saving it yet, so the
// UI can show what the controller reports.
func (s *Server) setupConnect(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Port string `json:"port"`
		Baud int    `json:"baud"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		fail(w, 400, err)
		return
	}
	if req.Port == "" {
		fail(w, 400, errors.New("pick a port"))
		return
	}
	if s.m.Busy() {
		fail(w, 409, errors.New("laser is busy"))
		return
	}
	s.m.SetOpener(grbl.SerialOpener(req.Port, req.Baud))
	writeJSON(w, map[string]string{"port": req.Port})
}

// setupDisconnect drops the serial connection; the saved port stays, so
// Reconnect (setupConnect) brings it back.
func (s *Server) setupDisconnect(w http.ResponseWriter, r *http.Request) {
	if s.m.Busy() {
		fail(w, 409, errors.New("laser is busy"))
		return
	}
	s.m.SetOpener(nil)
	writeJSON(w, map[string]bool{"ok": true})
}

// setupCamera previews a camera before saving.
func (s *Server) setupCamera(w http.ResponseWriter, r *http.Request) {
	var cam CameraConfig
	if err := json.NewDecoder(r.Body).Decode(&cam); err != nil {
		fail(w, 400, err)
		return
	}
	s.cam.configure(cam)
	writeJSON(w, cam)
}

// setupSave stores the configuration in the config file.
func (s *Server) setupSave(w http.ResponseWriter, r *http.Request) {
	s.cfgMu.Lock()
	cur := s.cfg
	s.cfgMu.Unlock()
	// Decode into a deep copy: decoding into a shallow copy would overwrite the slices and pointers the live
	// configuration shares with it (calibration profiles and their dots, materials) even if the save is then rejected.
	cfg, err := deepCopyConfig(cur)
	if err != nil {
		fail(w, 500, err)
		return
	}
	if err := json.NewDecoder(r.Body).Decode(&cfg); err != nil {
		fail(w, 400, err)
		return
	}
	// Materials are edited through /api/presets only.
	cfg.Preset, cfg.Presets, cfg.ActivePreset = cur.Preset, cur.Presets, cur.ActivePreset
	if cfg.SerialPort == "" {
		fail(w, 400, errors.New("pick a port"))
		return
	}
	if cfg.Preset.Cut.Passes < 1 || cfg.Preset.Score.Passes < 1 || cfg.Preset.Engrave.Passes < 1 {
		fail(w, 400, errors.New("passes must be at least 1"))
		return
	}
	switch cfg.Origin {
	case "front-left", "front-right", "back-left", "back-right":
	default:
		fail(w, 400, errors.New("origin must be front-left, front-right, back-left or back-right"))
		return
	}
	if cfg.BedWidth < 10 || cfg.BedWidth > 2000 || cfg.BedHeight < 10 || cfg.BedHeight > 2000 {
		fail(w, 400, errors.New("work area must be 10 to 2000 mm"))
		return
	}
	cfg.Name = strings.TrimSpace(cfg.Name)
	if len(cfg.Name) > 60 {
		fail(w, 400, errors.New("name must be at most 60 characters"))
		return
	}
	if err := cfg.UI.validate(); err != nil {
		fail(w, 400, err)
		return
	}
	if err := cfg.Camera.validateCalibrations(); err != nil {
		fail(w, 400, err)
		return
	}
	cfg.Camera.deriveCalibration() // whatever Calibration the client sent is ignored: the active profile decides
	if err := cfg.validateDevice(); err != nil {
		fail(w, 400, err)
		return
	}
	b, _ := json.MarshalIndent(cfg, "", "  ")
	if err := os.WriteFile(s.cfgPath, append(b, '\n'), 0o644); err != nil {
		fail(w, 500, err)
		return
	}
	s.cfgMu.Lock()
	old := s.cfg
	s.cfg = cfg
	s.cfgMu.Unlock()
	st := s.m.Snapshot()
	samePort := st.Connected && (st.Port == cfg.SerialPort || (cfg.SerialPort == grbl.SimPort && st.Port == "simulator"))
	if !samePort || old.Baud != cfg.Baud {
		s.m.SetOpener(grbl.SerialOpener(cfg.SerialPort, cfg.Baud))
	}
	s.cam.configure(cfg.Camera)
	s.getConfig(w, r)
}

// deepCopyConfig copies a configuration so that nothing, not even a slice or a pointer, is shared with the original.
func deepCopyConfig(c Config) (Config, error) {
	b, err := json.Marshal(c)
	if err != nil {
		return Config{}, err
	}
	var out Config
	return out, json.Unmarshal(b, &out)
}

func (c *Config) validateDevice() error {
	if c.AirAssistCmd == "" {
		c.AirAssistCmd = "M8"
	}
	if c.AirAssistCmd != "M7" && c.AirAssistCmd != "M8" {
		return errors.New("air assist command must be M7 or M8")
	}
	if c.WhitespaceSpeed < 0 || c.WhitespaceSpeed > 60000 {
		return errors.New("fast whitespace speed must be 0 to 60000 mm/min")
	}
	items := []string{}
	for _, it := range c.Checklist.Items {
		if it = strings.TrimSpace(it); it != "" {
			if len(it) > 120 {
				return errors.New("checklist items must be at most 120 characters")
			}
			items = append(items, it)
		}
	}
	if len(items) > 20 {
		return errors.New("checklist can have at most 20 items")
	}
	c.Checklist.Items = items
	if c.Finish.X < 0 || c.Finish.Y < 0 || c.Finish.X > 2000 || c.Finish.Y > 2000 {
		return errors.New("finish position must be 0 to 2000 mm")
	}
	if c.Frame.Power < 0 || c.Frame.Power > 100 || c.Frame.Speed < 1 || c.Frame.Speed > 60000 {
		return errors.New("frame power must be 0 to 100 % and speed 1 to 60000 mm/min")
	}
	return nil
}
