package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strings"

	"github.com/konrad/burnbox/internal/gcode"
)

// Material presets: one set of three operations per material. Config.Preset is
// the active one (a copy of the entry in Config.Presets named ActivePreset),
// which is what jobs are generated with.

func op(power, speed float64, passes int) gcode.Op {
	return gcode.Op{Power: power, Speed: speed, Passes: passes}
}
func off(o gcode.Op) gcode.Op { o.Off = true; return o }

// SeedPresets are typical starting values for a 20 W diode laser.
func SeedPresets() []gcode.Preset {
	base := func(name, cat, color string, grain, dark bool, note string, cut, score, eng gcode.Op) gcode.Preset {
		return gcode.Preset{
			Name: name, Category: cat, Color: color, Grain: grain, Dark: dark, Note: note, Starting: true,
			Cut: cut, Score: score, Engrave: eng,
			LineInterval: 0.1, Overscan: 3, AirAssist: true, MaxS: 1000, TravelSpeed: 6000,
		}
	}
	return []gcode.Preset{
		base("Plywood 3 mm", "Wood", "#c9a77a", true, false, "Mask with tape against smoke stains", op(100, 300, 2), op(35, 3000, 1), op(45, 6000, 1)),
		base("Plywood 4 mm", "Wood", "#c6a275", true, false, "Between 3 and 6 mm: add a pass if the glue layer stops the beam", op(100, 200, 2), op(35, 3000, 1), op(45, 6000, 1)),
		base("Plywood 6 mm", "Wood", "#c29d6e", true, false, "Glue layers can stop the beam: add a pass", op(100, 200, 3), op(35, 3000, 1), op(45, 6000, 1)),
		base("Basswood 3 mm", "Wood", "#e2cda3", true, false, "Very even, good for first tests", op(100, 450, 1), op(25, 3000, 1), op(35, 6000, 1)),
		base("MDF 3 mm", "Wood", "#a07e58", false, false, "Dusty smoke: air assist on", op(100, 250, 2), op(30, 3000, 1), op(40, 6000, 1)),
		base("Black acrylic 3 mm", "Plastic", "#1c1c1e", false, true, "Opaque dark colours only", op(100, 150, 3), op(25, 2000, 1), off(op(30, 3000, 1))),
		base("Cardboard 2 mm", "Paper and leather", "#b99467", false, false, "Watch for flames, never leave it", op(60, 1500, 1), op(15, 4000, 1), off(op(20, 4000, 1))),
		base("Leather 2 mm", "Paper and leather", "#7d4f33", false, true, "Veg-tan only, not chrome-tanned", op(100, 400, 2), op(20, 3000, 1), op(25, 6000, 1)),
		base("Slate", "Stone and metal", "#3b4045", false, true, "Engraves light grey", off(op(100, 300, 1)), op(50, 2000, 1), op(60, 3000, 1)),
		base("Anodised aluminium", "Stone and metal", "#2d5f8f", false, true, "Removes the colour, does not cut", off(op(100, 300, 1)), op(80, 1500, 1), op(90, 2000, 1)),
	}
}

// MigratePresets seeds the list on first start and folds the single preset of
// older configs into it.
func (c *Config) MigratePresets() {
	defer c.addNewSeeds()
	if len(c.Presets) == 0 {
		c.Presets = SeedPresets()
		if c.Preset.Name != "" {
			i := c.presetIndex(c.Preset.Name)
			if i < 0 {
				c.Presets = append(c.Presets, gcode.Preset{})
				i = len(c.Presets) - 1
			}
			keep := c.Presets[i]
			c.Presets[i] = c.Preset
			if keep.Category != "" {
				c.Presets[i].Category, c.Presets[i].Color, c.Presets[i].Grain, c.Presets[i].Dark = keep.Category, keep.Color, keep.Grain, keep.Dark
			}
			c.Presets[i].Starting = c.Preset.Starting
		}
	}
	if i := c.presetIndex(c.ActivePreset); i >= 0 {
		c.Preset = c.Presets[i]
		return
	}
	if i := c.presetIndex(c.Preset.Name); i >= 0 {
		c.ActivePreset = c.Preset.Name
		return
	}
	c.ActivePreset = c.Presets[0].Name
	c.Preset = c.Presets[0]
}

// seedVersion counts the releases that added seeded materials; newSeeds says
// in which one each was added. Existing configs get the ones they have not seen
// once, so a seed the user deleted does not come back on every start.
const seedVersion = 2

var newSeeds = map[string]int{"Plywood 4 mm": 2}

func (c *Config) addNewSeeds() {
	if c.SeedVersion >= seedVersion {
		return
	}
	for _, sp := range SeedPresets() {
		if newSeeds[sp.Name] <= c.SeedVersion || c.presetIndex(sp.Name) >= 0 {
			continue
		}
		at := len(c.Presets)
		if i := c.presetIndex("Plywood 3 mm"); i >= 0 && sp.Category == "Wood" {
			at = i + 1
		}
		c.Presets = append(c.Presets[:at], append([]gcode.Preset{sp}, c.Presets[at:]...)...)
	}
	c.SeedVersion = seedVersion
}

func (c *Config) presetIndex(name string) int {
	for i, p := range c.Presets {
		if p.Name == name {
			return i
		}
	}
	return -1
}

func validOp(name string, o gcode.Op) error {
	switch {
	case o.Power < 0 || o.Power > 100:
		return fmt.Errorf("%s power must be 0 to 100 %%", name)
	case o.Speed < 10 || o.Speed > 20000:
		return fmt.Errorf("%s speed must be 10 to 20000 mm/min", name)
	case o.Passes < 1 || o.Passes > 20:
		return fmt.Errorf("%s passes must be 1 to 20", name)
	}
	return nil
}

func validatePreset(p *gcode.Preset) error {
	p.Name = strings.TrimSpace(p.Name)
	if p.Name == "" || len(p.Name) > 60 {
		return errors.New("material name must be 1 to 60 characters")
	}
	for _, o := range []struct {
		n string
		o gcode.Op
	}{{"cut", p.Cut}, {"engrave lines", p.Score}, {"engrave image", p.Engrave}} {
		if err := validOp(o.n, o.o); err != nil {
			return err
		}
	}
	if p.LineInterval < 0.03 || p.LineInterval > 1 {
		return errors.New("line interval must be 0.03 to 1 mm")
	}
	if p.Overscan < 0 || p.Overscan > 20 {
		return errors.New("overscan must be 0 to 20 mm")
	}
	if p.Category == "" {
		p.Category = "Custom"
	}
	if p.Color == "" {
		p.Color = "#c9a77a"
	}
	if len(p.Note) > 200 || len(p.Color) > 9 || len(p.Category) > 40 {
		return errors.New("material text is too long")
	}
	if p.MaxS <= 0 {
		p.MaxS = 1000
	}
	if p.TravelSpeed <= 0 {
		p.TravelSpeed = 6000
	}
	return nil
}

// persist writes the config file; the caller holds cfgMu.
func (s *Server) persistLocked() error {
	b, _ := json.MarshalIndent(s.cfg, "", "  ")
	return os.WriteFile(s.cfgPath, append(b, '\n'), 0o644)
}

func (s *Server) presetsJSON(w http.ResponseWriter) {
	cfg := s.config()
	writeJSON(w, map[string]any{"presets": cfg.Presets, "active": cfg.ActivePreset})
}

func (s *Server) getPresets(w http.ResponseWriter, r *http.Request) { s.presetsJSON(w) }

// postPreset creates or updates a preset by name. Editing the active one
// changes what the next job is generated with; a loaded job follows.
func (s *Server) postPreset(w http.ResponseWriter, r *http.Request) {
	var p gcode.Preset
	if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
		fail(w, 400, err)
		return
	}
	if err := validatePreset(&p); err != nil {
		fail(w, 400, err)
		return
	}
	p.Starting = false // saved by a person, so no longer a seeded guess
	if s.m.Busy() {
		fail(w, 409, errors.New("laser is busy"))
		return
	}
	s.cfgMu.Lock()
	presets := append([]gcode.Preset{}, s.cfg.Presets...)
	s.cfg.Presets = presets
	i := s.cfg.presetIndex(p.Name)
	if i < 0 {
		s.cfg.Presets = append(s.cfg.Presets, p)
	} else {
		s.cfg.Presets[i] = p
	}
	active := p.Name == s.cfg.ActivePreset
	if active {
		s.cfg.Preset = p
	}
	err := s.persistLocked()
	s.cfgMu.Unlock()
	if err != nil {
		fail(w, 500, err)
		return
	}
	if active {
		s.regenJob(true)
	}
	s.presetsJSON(w)
}

func (s *Server) deletePreset(w http.ResponseWriter, r *http.Request) {
	name := r.URL.Query().Get("name")
	s.cfgMu.Lock()
	i := s.cfg.presetIndex(name)
	switch {
	case i < 0:
		s.cfgMu.Unlock()
		fail(w, 404, errors.New("no such material"))
		return
	case name == s.cfg.ActivePreset:
		s.cfgMu.Unlock()
		fail(w, 409, errors.New("switch to another material before deleting this one"))
		return
	}
	s.cfg.Presets = append(append([]gcode.Preset{}, s.cfg.Presets[:i]...), s.cfg.Presets[i+1:]...)
	err := s.persistLocked()
	s.cfgMu.Unlock()
	if err != nil {
		fail(w, 500, err)
		return
	}
	s.presetsJSON(w)
}

func (s *Server) postActivePreset(w http.ResponseWriter, r *http.Request) {
	var req struct{ Name string }
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		fail(w, 400, err)
		return
	}
	if s.m.Busy() {
		fail(w, 409, errors.New("laser is busy"))
		return
	}
	s.cfgMu.Lock()
	i := s.cfg.presetIndex(req.Name)
	if i < 0 {
		s.cfgMu.Unlock()
		fail(w, 404, errors.New("no such material"))
		return
	}
	s.cfg.ActivePreset = req.Name
	s.cfg.Preset = s.cfg.Presets[i]
	err := s.persistLocked()
	s.cfgMu.Unlock()
	if err != nil {
		fail(w, 500, err)
		return
	}
	s.regenJob(true)
	s.getConfig(w, r)
}

// postGrbl changes a few safe controller settings, for the "fix" buttons.
func (s *Server) postGrbl(w http.ResponseWriter, r *http.Request) {
	var req struct{ Key, Value string }
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		fail(w, 400, err)
		return
	}
	allowed := map[string][]string{"$32": {"0", "1"}, "$22": {"0", "1"}}
	ok := false
	for _, v := range allowed[req.Key] {
		ok = ok || v == req.Value
	}
	if !ok {
		fail(w, 400, errors.New("this setting cannot be changed from here"))
		return
	}
	s.run(w, "setting", "Set "+req.Key, []string{req.Key + "=" + req.Value, "$$"})
}
