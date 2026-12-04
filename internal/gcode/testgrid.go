package gcode

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// Test grid squares are 8 mm with 2 mm gaps.
const (
	GridCell = 8.0
	GridGap  = 2.0

	gridSteps    = 10   // squares across and down
	gridLeft     = 14.0 // mm left of a grid for the speed numbers and label
	gridTop      = 11.0 // mm above a grid for the power numbers and title
	gridSections = 12.0 // mm between the two grids of a "both" board
	numHeight    = 2.5  // mm, numbers
	titleHeight  = 3.0  // mm, titles and axis names

	// Labels are burned lightly, whatever the grid squares use.
	labelPower = 40.0
	labelSpeed = 3000.0
)

// GridCellSpec is the setting one square of a test grid is burned with.
type GridCellSpec struct {
	Power  float64 `json:"power"`
	Speed  float64 `json:"speed"` // mm/min
	Passes int     `json:"passes"`
}

// GridSection is one grid of squares on the board: Cells[row*Cols+col], row 0
// at the front (lowest Y, fastest speed), column 0 at the left (lowest power).
// X and Y are the lower-left corner of the first square on the board.
type GridSection struct {
	Mode  string         `json:"mode"` // engrave or cut
	Cols  int            `json:"cols"`
	Rows  int            `json:"rows"`
	X     float64        `json:"x"`
	Y     float64        `json:"y"`
	Cells []GridCellSpec `json:"cells"`
}

// TestGrid is a board of one or two grids of test squares with burned labels.
type TestGrid struct {
	Mode     string        `json:"mode"` // engrave, cut or both
	Cell     float64       `json:"cell"`
	Gap      float64       `json:"gap"`
	Width    float64       `json:"width"`
	Height   float64       `json:"height"`
	Sections []GridSection `json:"sections"`
	Labels   [][]Point     `json:"labels"` // stroke polylines of the titles, axis names and numbers
}

// NewTestGrid returns the board for a mode. Both grids run power 10 to 100 %
// across. Engrave varies speed from 25 mm/s (top) to 250 mm/s, cut from
// 2 mm/s (top) to 20 mm/s, one pass. With "both" the cut grid sits left of the
// engrave grid.
func NewTestGrid(mode string) (TestGrid, error) {
	g := TestGrid{Mode: mode, Cell: GridCell, Gap: GridGap}
	var modes []string
	switch mode {
	case "engrave", "cut":
		modes = []string{mode}
	case "both":
		modes = []string{"cut", "engrave"}
	default:
		return g, fmt.Errorf("mode must be engrave, cut or both")
	}
	side := gridSteps*g.Cell + (gridSteps-1)*g.Gap
	x := 0.0
	for _, m := range modes {
		s := GridSection{Mode: m, Cols: gridSteps, Rows: gridSteps, X: x + gridLeft}
		for r := 0; r < gridSteps; r++ {
			// Front row is the fastest; speed in mm/s is (10-r) steps of 25 or 2.
			mmps := float64(gridSteps-r) * 25
			if m == "cut" {
				mmps = float64(gridSteps-r) * 2
			}
			for c := 0; c < gridSteps; c++ {
				s.Cells = append(s.Cells, GridCellSpec{Power: float64(c+1) * 10, Speed: mmps * 60, Passes: 1})
			}
		}
		g.Sections = append(g.Sections, s)
		x += gridLeft + side + gridSections
	}
	g.Width = x - gridSections
	g.Height = side + gridTop
	g.Labels = g.labelStrokes()
	return g, nil
}

// Size is the width and height of the whole board in mm.
func (g TestGrid) Size() (float64, float64) { return g.Width, g.Height }

// Origin of square i of a section: its lower-left corner.
func (g TestGrid) Origin(s GridSection, i int) Point {
	col, row := i%s.Cols, i/s.Cols
	return Point{X: s.X + float64(col)*(g.Cell+g.Gap), Y: s.Y + float64(row)*(g.Cell+g.Gap)}
}

// Generate burns the board with its lower-left corner at 0,0 (the job offset
// places it): engrave grids first, then the labels, then cut grids, so the cut
// squares drop out last. Engrave squares are filled with lines at the preset's
// line interval; cut squares are outlines.
func (g TestGrid) Generate(p Preset) []string {
	if p.MaxS <= 0 {
		p.MaxS = 1000
	}
	out := []string{"G21", "G90", "M5", "G0 F" + Num(p.TravelSpeed)}
	if p.AirAssist {
		out = append(out, p.airOn())
	}
	n := 0
	for _, mode := range []string{"engrave", "label", "cut"} {
		if mode == "label" {
			out = append(out, g.labels(p)...)
			continue
		}
		for _, s := range g.Sections {
			if s.Mode == mode {
				out = append(out, g.squares(s, p, &n)...)
			}
		}
	}
	out = append(out, "M5")
	if p.AirAssist {
		out = append(out, "M9")
	}
	return Clean(strings.Join(out, "\n"))
}

func (g TestGrid) squares(sec GridSection, p Preset, n *int) []string {
	interval := math.Max(p.LineInterval, 0.05)
	var out []string
	for i, c := range sec.Cells {
		o := g.Origin(sec, i)
		s := Num(math.Round(c.Power / 100 * p.MaxS))
		*n++
		out = append(out, fmt.Sprintf("M4 S0 ; square %d", *n))
		if sec.Mode == "engrave" {
			ltr := true
			for y := interval / 2; y < g.Cell; y += interval {
				x0, x1 := o.X, o.X+g.Cell
				if !ltr {
					x0, x1 = x1, x0
				}
				out = append(out, "G0 X"+Num(x0)+" Y"+Num(o.Y+y), "G1 F"+Num(c.Speed)+" S"+s, "G1 X"+Num(x1), "S0")
				ltr = !ltr
			}
			continue
		}
		for pass := 0; pass < c.Passes; pass++ {
			out = append(out, "G0 X"+Num(o.X)+" Y"+Num(o.Y), "G1 F"+Num(c.Speed)+" S"+s,
				"G1 X"+Num(o.X+g.Cell)+" Y"+Num(o.Y), "G1 X"+Num(o.X+g.Cell)+" Y"+Num(o.Y+g.Cell),
				"G1 X"+Num(o.X)+" Y"+Num(o.Y+g.Cell), "G1 X"+Num(o.X)+" Y"+Num(o.Y), "S0")
		}
	}
	return out
}

// labelStrokes lays out the titles, axis names and the power and speed numbers.
func (g TestGrid) labelStrokes() [][]Point {
	pitch := g.Cell + g.Gap
	side := float64(gridSteps)*g.Cell + float64(gridSteps-1)*g.Gap
	var strokes [][]Point
	for _, s := range g.Sections {
		top := s.Y + side
		title := strings.ToUpper(s.Mode) + " TEST GRID"
		strokes = append(strokes, TextStrokes(title, s.X, top+7.5, titleHeight, false)...)
		strokes = append(strokes, TextStrokes("POWER", s.X+0.72*side-TextWidth("POWER", titleHeight)/2, top+7.5, titleHeight, false)...)
		strokes = append(strokes, TextStrokes("SPEED", s.X-gridLeft+titleHeight, s.Y+(side-TextWidth("SPEED", titleHeight))/2, titleHeight, true)...)
		for c := 0; c < s.Cols; c++ {
			t := strconv.Itoa(int(s.Cells[c].Power))
			strokes = append(strokes, TextStrokes(t, s.X+float64(c)*pitch+(g.Cell-TextWidth(t, numHeight))/2, top+2, numHeight, false)...)
		}
		for r := 0; r < s.Rows; r++ {
			t := strconv.Itoa(int(math.Round(s.Cells[r*s.Cols].Speed / 60)))
			strokes = append(strokes, TextStrokes(t, s.X-2-TextWidth(t, numHeight), s.Y+float64(r)*pitch+(g.Cell-numHeight)/2, numHeight, false)...)
		}
	}
	return strokes
}

// labels burns the label strokes.
func (g TestGrid) labels(p Preset) []string {
	s := Num(math.Round(labelPower / 100 * p.MaxS))
	out := []string{"M4 S0 ; labels"}
	for _, st := range g.labelStrokes() {
		out = append(out, "G0 X"+Num(st[0].X)+" Y"+Num(st[0].Y), "G1 F"+Num(labelSpeed)+" S"+s)
		for _, q := range st[1:] {
			out = append(out, "G1 X"+Num(q.X)+" Y"+Num(q.Y))
		}
		out = append(out, "S0")
	}
	return out
}
