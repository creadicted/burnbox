package gcode

import (
	"strings"
	"testing"
)

func customSpec() CustomSpec {
	return CustomSpec{Mode: "cut", Power: 50, Speed: 600, Passes: 2,
		Cols: AxisSpec{Param: "power", Step: 10, Below: 2, Above: 2},
		Rows: AxisSpec{Param: "passes", Step: 1, Below: 1, Above: 1}}
}

func TestCustomGridHasTheBaseBlockInTheMiddle(t *testing.T) {
	g, err := NewCustomGrid(customSpec())
	if err != nil {
		t.Fatal(err)
	}
	s := g.Sections[0]
	if s.Cols != 5 || s.Rows != 3 || len(s.Cells) != 15 || s.ColAxis != "power" || s.RowAxis != "passes" {
		t.Fatalf("shape %dx%d %s/%s", s.Cols, s.Rows, s.ColAxis, s.RowAxis)
	}
	// Row 0 is the front. Power runs 30..70 across, passes 1..3 up the rows, speed is the base everywhere.
	for r := 0; r < 3; r++ {
		for c := 0; c < 5; c++ {
			x := s.Cells[r*5+c]
			if x.Power != 30+float64(c)*10 || x.Passes != 1+r || x.Speed != 600 {
				t.Fatalf("cell %d,%d = %+v", r, c, x)
			}
		}
	}
	if base := s.Cells[1*5+2]; base.Power != 50 || base.Passes != 2 {
		t.Fatalf("base block not in the middle: %+v", base)
	}
	checkBoard(t, g)
}

// checkBoard burns the board and checks labels and squares stay inside its size, with marks on line boundaries.
func checkBoard(t *testing.T, g TestGrid) {
	t.Helper()
	w, h := g.Size()
	for _, st := range g.Labels {
		for _, q := range st {
			if q.X < -0.01 || q.Y < -0.01 || q.X > w+0.01 || q.Y > h+0.01 {
				t.Fatalf("label point %+v outside %v x %v", q, w, h)
			}
		}
	}
	lines, marks, _ := g.GenerateMarked(gridPreset())
	a := Analyze(lines, 6000)
	if a.Bounds.MinX < -0.01 || a.Bounds.MinY < -0.01 || a.Bounds.MaxX > w+0.01 || a.Bounds.MaxY > h+0.01 {
		t.Fatalf("bounds %+v exceed %v x %v", a.Bounds, w, h)
	}
	n := 0
	for _, s := range g.Sections {
		n += len(s.Cells)
	}
	if len(marks) != n {
		t.Fatalf("%d marks for %d squares", len(marks), n)
	}
}

func TestCustomGridOneRowAndEngravePasses(t *testing.T) {
	sp := customSpec()
	sp.Rows = AxisSpec{}
	g, err := NewCustomGrid(sp)
	if err != nil {
		t.Fatal(err)
	}
	if s := g.Sections[0]; s.Rows != 1 || s.Cols != 5 || s.RowAxis != "" {
		t.Fatalf("one row: %+v", s)
	}
	checkBoard(t, g)

	// A narrow, tall grid (two columns) still holds its title and the rotated axis name.
	sp.Cols, sp.Rows = AxisSpec{Param: "power", Step: 10, Below: 0, Above: 1}, AxisSpec{Param: "speed", Step: 100, Below: 1, Above: 1}
	g, _ = NewCustomGrid(sp)
	checkBoard(t, g)

	// Passes repeat an engrave fill.
	e := customSpec()
	e.Mode = "engrave"
	one := e
	one.Passes = 1
	two := e
	two.Passes = 2
	a, _ := NewCustomGrid(one)
	b, _ := NewCustomGrid(two)
	la, lb := a.Generate(gridPreset()), b.Generate(gridPreset())
	if !(len(lb) > len(la)) {
		t.Fatalf("two passes should have more lines than one: %d vs %d", len(lb), len(la))
	}
}

func TestCustomGridRefusesWhatCannotBeBurned(t *testing.T) {
	sp := customSpec()
	sp.Power = 100 // two steps of 10 above 100 %
	if _, err := NewCustomGrid(sp); err == nil || !strings.Contains(err.Error(), "Power") {
		t.Fatalf("power over 100 %%: %v", err)
	}
	sp = customSpec()
	sp.Rows = AxisSpec{Param: "power", Step: 5, Below: 1, Above: 1}
	if _, err := NewCustomGrid(sp); err == nil {
		t.Fatal("the same setting across and down should be refused")
	}
	sp = customSpec()
	sp.Cols, sp.Rows = AxisSpec{}, AxisSpec{}
	if _, err := NewCustomGrid(sp); err == nil {
		t.Fatal("a grid where nothing changes should be refused")
	}
	sp = customSpec()
	sp.Cols.Above = 9
	if _, err := NewCustomGrid(sp); err == nil {
		t.Fatal("too many squares should be refused")
	}
	sp = customSpec()
	sp.Speed = 5
	if _, err := NewCustomGrid(sp); err == nil {
		t.Fatal("a speed below the limit should be refused")
	}
}

func TestCustomGridNextRound(t *testing.T) {
	g, _ := NewCustomGrid(customSpec())
	// Pick the middle of the grid: the base moves there and steps halve, passes stay whole.
	n, err := g.Next(0, 1*5+3) // 60 %, 2 passes
	if err != nil {
		t.Fatal(err)
	}
	s := n.Sections[0]
	if n.Round != 2 || s.Cols != 5 || s.Rows != 3 || s.Custom == nil {
		t.Fatalf("next round: %+v", n.Round)
	}
	if base := s.Cells[1*5+2]; base.Power != 60 || base.Passes != 2 {
		t.Fatalf("base block of the next round: %+v", base)
	}
	if s.Cells[3].Power-s.Cells[2].Power != 5 {
		t.Fatalf("power step should halve to 5, got %v", s.Cells[3].Power-s.Cells[2].Power)
	}
	if s.Cells[5].Passes-s.Cells[0].Passes != 1 {
		t.Fatalf("passes steps stay 1")
	}
	// The right end: the step stays and the range moves past it.
	n, _ = g.Next(0, 1*5+4) // 70 %
	if st := n.Sections[0].Custom.Cols.Step; st != 10 {
		t.Fatalf("edge: step %v", st)
	}
	// At 100 % there is no room beyond: the base moves down so nothing exceeds 100 %.
	top := customSpec()
	top.Power = 80
	g, _ = NewCustomGrid(top)
	n, err = g.Next(0, 1*5+4) // 100 %
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range n.Sections[0].Cells {
		if c.Power > 100 {
			t.Fatalf("power %v over 100", c.Power)
		}
	}
	checkBoard(t, n)
}

func TestCustomGridRemembersWhereItStarted(t *testing.T) {
	g, _ := NewCustomGrid(customSpec())
	if g.Sections[0].CustomStart == nil || g.Sections[0].CustomStart.Power != 50 {
		t.Fatal("round 1 should remember its spec")
	}
	n, _ := g.Next(0, 7)
	n, _ = n.Next(0, 7)
	if st := n.Sections[0].CustomStart; st == nil || st.Power != 50 || st.Cols.Step != 10 || n.Round != 3 {
		t.Fatalf("round 3 start: %+v", st)
	}
}
