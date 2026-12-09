package gcode

import (
	"fmt"
	"math"
)

// A custom test grid is built by hand: a base block (power, speed, passes) and one or two settings that
// step up and down from it, in columns and in rows. The base block sits in the middle of an axis that has
// as many steps below it as above.

// Limits of one burned setting, and the smallest step a refined round goes down to.
const (
	customMinPower, customMaxPower = 1.0, 100.0
	maxAxisSquares                 = 9
)

// AxisSpec says how one setting changes along the columns or the rows of a custom grid.
type AxisSpec struct {
	Param string  `json:"param"` // power, speed or passes; "" when nothing changes along this axis
	Step  float64 `json:"step"`  // between neighbouring squares: %, mm/min or whole passes
	Below int     `json:"below"` // squares with less of it than the base block (left, or at the front)
	Above int     `json:"above"` // squares with more of it (right, or at the back)
}

func (a AxisSpec) count() int {
	if a.Param == "" {
		return 1
	}
	return a.Below + 1 + a.Above
}

// CustomSpec is a hand-made test: what the base block is burned with and what changes beside it.
type CustomSpec struct {
	Mode   string   `json:"mode"`   // engrave or cut
	Power  float64  `json:"power"`  // %
	Speed  float64  `json:"speed"`  // mm/min
	Passes int      `json:"passes"` // whole passes
	Cols   AxisSpec `json:"cols"`   // changes from left to right
	Rows   AxisSpec `json:"rows"`   // changes from front to back
}

func paramName(p string) string {
	switch p {
	case "power":
		return "Power"
	case "speed":
		return "Speed"
	}
	return "Passes"
}

func paramLimits(p string) (lo, hi float64) {
	switch p {
	case "power":
		return customMinPower, customMaxPower
	case "speed":
		return minSpeed, maxSpeed
	}
	return 1, maxPasses
}

func (sp CustomSpec) base(param string) float64 {
	switch param {
	case "power":
		return sp.Power
	case "speed":
		return sp.Speed
	}
	return float64(sp.Passes)
}

// axisValues are the values of an axis, lowest first, with the base value `below` steps from the start.
func (sp CustomSpec) axisValues(a AxisSpec) ([]float64, error) {
	if a.Param == "" {
		return []float64{0}, nil
	}
	lo, hi := paramLimits(a.Param)
	b := sp.base(a.Param)
	out := make([]float64, a.count())
	for i := range out {
		v := b + float64(i-a.Below)*a.Step
		if a.Param == "passes" {
			v = math.Round(v)
		} else {
			v = math.Round(v*10) / 10
		}
		out[i] = v
	}
	if out[0] < lo-1e-9 || out[len(out)-1] > hi+1e-9 {
		return nil, fmt.Errorf("%s would run from %s to %s, outside %s to %s: use fewer steps or a smaller step",
			paramName(a.Param), Num(out[0]), Num(out[len(out)-1]), Num(lo), Num(hi))
	}
	return out, nil
}

func (sp CustomSpec) validate() error {
	if sp.Mode != "engrave" && sp.Mode != "cut" {
		return fmt.Errorf("mode must be engrave or cut")
	}
	if sp.Power < customMinPower || sp.Power > customMaxPower {
		return fmt.Errorf("power must be %s to %s %%", Num(customMinPower), Num(customMaxPower))
	}
	if sp.Speed < minSpeed || sp.Speed > maxSpeed {
		return fmt.Errorf("speed must be %s to %s mm/min", Num(minSpeed), Num(maxSpeed))
	}
	if sp.Passes < 1 || sp.Passes > maxPasses {
		return fmt.Errorf("passes must be 1 to %d", maxPasses)
	}
	for _, a := range []AxisSpec{sp.Cols, sp.Rows} {
		switch a.Param {
		case "":
			continue
		case "power", "speed", "passes":
		default:
			return fmt.Errorf("a setting that changes must be power, speed or passes")
		}
		if a.Step <= 0 || (a.Param == "passes" && math.Round(a.Step) < 1) {
			return fmt.Errorf("the step of %s must be above zero", paramName(a.Param))
		}
		if a.Below < 0 || a.Above < 0 || a.count() < 2 || a.count() > maxAxisSquares {
			return fmt.Errorf("%s needs 2 to %d squares: pick how many steps go below and above the base block", paramName(a.Param), maxAxisSquares)
		}
	}
	if sp.Cols.Param == "" && sp.Rows.Param == "" {
		return fmt.Errorf("pick a setting to change across or down")
	}
	if sp.Cols.Param == sp.Rows.Param {
		return fmt.Errorf("across and down must change different settings")
	}
	return nil
}

// NewCustomGrid returns round 1 of a custom test.
func NewCustomGrid(sp CustomSpec) (TestGrid, error) {
	g, err := buildCustomGrid(sp, 1)
	if err == nil {
		start := sp
		g.Sections[0].CustomStart = &start
	}
	return g, err
}

func buildCustomGrid(sp CustomSpec, round int) (TestGrid, error) {
	if err := sp.validate(); err != nil {
		return TestGrid{}, err
	}
	cols, err := sp.axisValues(sp.Cols)
	if err != nil {
		return TestGrid{}, err
	}
	rows, err := sp.axisValues(sp.Rows)
	if err != nil {
		return TestGrid{}, err
	}
	cs := sp
	s := GridSection{Mode: sp.Mode, ColAxis: sp.Cols.Param, RowAxis: sp.Rows.Param, Cols: len(cols), Rows: len(rows), Custom: &cs}
	set := func(c *GridCellSpec, param string, v float64) {
		switch param {
		case "power":
			c.Power = v
		case "speed":
			c.Speed = v
		case "passes":
			c.Passes = int(v)
		}
	}
	for r := range rows {
		for c := range cols {
			cell := GridCellSpec{Power: sp.Power, Speed: sp.Speed, Passes: sp.Passes}
			set(&cell, sp.Cols.Param, cols[c])
			set(&cell, sp.Rows.Param, rows[r])
			s.Cells = append(s.Cells, cell)
		}
	}
	g := TestGrid{Mode: sp.Mode, Round: round, Cell: GridCell, Gap: GridGap, Sections: []GridSection{s}}
	g.place()
	return g, nil
}

// Next returns the next round around square i of a section. A standard grid zooms in with
// Refine; a custom grid keeps its shape and goes around the picked square instead.
func (g TestGrid) Next(section, i int) (TestGrid, error) {
	n, err := g.next(section, i)
	n.LabelPower, n.LabelSpeed = g.LabelPower, g.LabelSpeed // the next round is labelled like this one
	return n, err
}

func (g TestGrid) next(section, i int) (TestGrid, error) {
	if section < 0 || section >= len(g.Sections) {
		return TestGrid{}, fmt.Errorf("no such grid")
	}
	s := g.Sections[section]
	if s.Custom == nil {
		spec, err := g.Refine(section, i)
		if err != nil {
			return TestGrid{}, err
		}
		return BuildTestGrid([]SectionSpec{spec}, g.Round+1), nil
	}
	if i < 0 || i >= len(s.Cells) {
		return TestGrid{}, fmt.Errorf("no such square")
	}
	c := s.Cells[i]
	sp := *s.Custom
	sp.Power, sp.Speed, sp.Passes = c.Power, c.Speed, c.Passes
	sp.Cols = refineAxis(sp, sp.Cols, i%s.Cols)
	sp.Rows = refineAxis(sp, sp.Rows, i/s.Cols)
	sp.fit(sp.Cols)
	sp.fit(sp.Rows)
	n, err := buildCustomGrid(sp, g.Round+1)
	if err == nil {
		n.Sections[0].CustomStart = s.CustomStart
	}
	return n, err
}

// refineAxis halves the step of an axis around the picked square, unless it is at the end of the axis with room
// beyond it: then the step stays so the range moves past that end. The base block moves back inside the limits
// when the range would leave them. Passes stay whole steps.
func refineAxis(sp CustomSpec, a AxisSpec, idx int) AxisSpec {
	if a.Param == "" {
		return a
	}
	lo, hi := paramLimits(a.Param)
	v := sp.base(a.Param)
	edge := idx == 0 && v-a.Step >= lo || idx == a.count()-1 && v+a.Step <= hi
	if !edge && a.Param != "passes" {
		minStep := 1.0
		if a.Param == "speed" {
			minStep = 5
		}
		a.Step = math.Max(math.Round(a.Step/2), minStep)
	}
	return a
}

// fit moves the base value of an axis' setting so the whole axis stays within the limits of that setting.
func (sp *CustomSpec) fit(a AxisSpec) {
	if a.Param == "" {
		return
	}
	lo, hi := paramLimits(a.Param)
	b := sp.base(a.Param)
	if top := b + float64(a.Above)*a.Step; top > hi {
		b -= top - hi
	}
	if bottom := b - float64(a.Below)*a.Step; bottom < lo {
		b += lo - bottom
	}
	switch a.Param {
	case "power":
		sp.Power = b
	case "speed":
		sp.Speed = b
	default:
		sp.Passes = int(math.Round(b))
	}
}
