package gcode

import (
	"fmt"
	"math"
	"strings"
)

// Test grid squares are 8 mm with 2 mm gaps.
const (
	GridCell = 8.0
	GridGap  = 2.0
)

// GridCellSpec is the setting one square of a test grid is burned with.
type GridCellSpec struct {
	Power  float64 `json:"power"`
	Speed  float64 `json:"speed"`
	Passes int     `json:"passes"`
}

// TestGrid describes a grid of test squares: Cells[row*Cols+col], row 0 at the
// front (Y = 0).
type TestGrid struct {
	Mode  string         `json:"mode"` // engrave or cut
	Cols  int            `json:"cols"`
	Rows  int            `json:"rows"`
	Cell  float64        `json:"cell"`
	Gap   float64        `json:"gap"`
	Cells []GridCellSpec `json:"cells"`
}

// NewTestGrid returns the grid for a mode. Engrave: power 20 to 80 % across,
// speed 6000 to 1000 mm/min down. Cut: speed 600 to 150 mm/min across at full
// power, one to three passes down.
func NewTestGrid(mode string) (TestGrid, error) {
	g := TestGrid{Mode: mode, Cell: GridCell, Gap: GridGap}
	switch mode {
	case "engrave":
		powers := []float64{20, 35, 50, 65, 80}
		speeds := []float64{6000, 4750, 3500, 2250, 1000}
		g.Cols, g.Rows = len(powers), len(speeds)
		for _, s := range speeds {
			for _, p := range powers {
				g.Cells = append(g.Cells, GridCellSpec{Power: p, Speed: s, Passes: 1})
			}
		}
	case "cut":
		speeds := []float64{600, 450, 300, 200, 150}
		g.Cols, g.Rows = len(speeds), 3
		for pass := 1; pass <= 3; pass++ {
			for _, s := range speeds {
				g.Cells = append(g.Cells, GridCellSpec{Power: 100, Speed: s, Passes: pass})
			}
		}
	default:
		return g, fmt.Errorf("mode must be engrave or cut")
	}
	return g, nil
}

// Size is the width and height of the whole grid in mm.
func (g TestGrid) Size() (float64, float64) {
	return float64(g.Cols)*g.Cell + float64(g.Cols-1)*g.Gap, float64(g.Rows)*g.Cell + float64(g.Rows-1)*g.Gap
}

// Origin of a cell: its lower-left corner.
func (g TestGrid) Origin(i int) Point {
	col, row := i%g.Cols, i/g.Cols
	return Point{X: float64(col) * (g.Cell + g.Gap), Y: float64(row) * (g.Cell + g.Gap)}
}

// Generate burns the grid with its lower-left corner at 0,0 (the job offset
// places it). Engrave squares are filled with lines at the preset's line
// interval; cut squares are outlines.
func (g TestGrid) Generate(p Preset) []string {
	if p.MaxS <= 0 {
		p.MaxS = 1000
	}
	interval := math.Max(p.LineInterval, 0.05)
	out := []string{"G21", "G90", "M5", "G0 F" + Num(p.TravelSpeed)}
	if p.AirAssist {
		out = append(out, p.airOn())
	}
	for i, c := range g.Cells {
		o := g.Origin(i)
		s := Num(math.Round(c.Power / 100 * p.MaxS))
		out = append(out, fmt.Sprintf("M4 S0 ; square %d", i+1))
		if g.Mode == "engrave" {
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
	out = append(out, "M5")
	if p.AirAssist {
		out = append(out, "M9")
	}
	return Clean(strings.Join(out, "\n"))
}
