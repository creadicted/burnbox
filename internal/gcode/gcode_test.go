package gcode

import (
	"math"
	"strings"
	"testing"
)

func TestTranslateKeepsRelativeMoves(t *testing.T) {
	in := []string{"G90", "G0 X1 Y2", "G91", "G1 X1 Y1", "G90", "G1 X5"}
	got := strings.Join(Translate(in, Point{10, 20}), "|")
	want := "G90|G0 X11 Y22|G91|G1 X1 Y1|G90|G1 X15"
	if got != want {
		t.Fatalf("got %s want %s", got, want)
	}
}

func TestGenerateOrdersInnerBeforeOuterAndCutsLast(t *testing.T) {
	sq := func(x, y, s float64) []Point {
		return []Point{{x, y}, {x + s, y}, {x + s, y + s}, {x, y + s}, {x, y}}
	}
	d := Design{Layers: []Layer{
		{Op: "cut", Paths: [][]Point{sq(0, 0, 50), sq(10, 10, 5)}},
		{Op: "engrave", Paths: [][]Point{sq(30, 30, 5)}},
	}}
	p := Preset{Cut: Op{Power: 100, Speed: 300, Passes: 1}, Score: Op{Power: 30, Speed: 1500, Passes: 1}, MaxS: 1000, TravelSpeed: 6000}
	lines, err := Generate(d, p)
	if err != nil {
		t.Fatal(err)
	}
	src := strings.Join(lines, "\n")
	engrave := strings.Index(src, "G0 X30 Y30")
	inner := strings.Index(src, "G0 X10 Y10")
	outer := strings.Index(src, "G0 X0 Y0")
	if !(engrave < inner && inner < outer) {
		t.Fatalf("wrong order (engrave %d, inner %d, outer %d):\n%s", engrave, inner, outer, src)
	}
	a := Analyze(lines, 6000)
	if a.Bounds.MinX != 0 || a.Bounds.MaxX != 50 || len(a.Cuts) != 3 {
		t.Fatalf("analysis: %+v", a.Bounds)
	}
}

func TestRasterRuns(t *testing.T) {
	r := &Raster{Width: 4, Height: 1, PixelSize: 1, Data: []byte{0, 255, 255, 0}}
	p := Preset{Engrave: Op{Power: 50, Speed: 3000, Passes: 1}, MaxS: 1000, Overscan: 2, LineInterval: 1}
	lines, err := Generate(Design{Raster: r}, p)
	if err != nil {
		t.Fatal(err)
	}
	src := strings.Join(lines, "\n")
	for _, want := range []string{"G0 X-1 Y0.5", "G1 X1 S0", "G1 X3 S500", "G1 X5 S0"} {
		if !strings.Contains(src, want) {
			t.Errorf("missing %q in\n%s", want, src)
		}
	}
}

func TestMirror(t *testing.T) {
	in := []string{"G90", "G0 X10 Y20", "G1 X30 Y40 F500", "G91", "G1 X5 Y-5", "G90", "G2 X10 Y10 I2 J-3", "X20 Y20 I1 J1", "G1 X1 Y1", "$H"}
	got := Mirror(in, true, false, 100, 50)
	want := []string{"G90", "G0 X90 Y20", "G1 X70 Y40 F500", "G91", "G1 X-5 Y-5", "G90", "G3 X90 Y10 I-2 J-3", "G3 X80 Y20 I-1 J1", "G1 X99 Y1", "$H"}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("line %d: got %q want %q", i, got[i], want[i])
		}
	}
	both := Mirror([]string{"G2 X10 Y10 I2 J3"}, true, true, 100, 50)
	if both[0] != "G2 X90 Y40 I-2 J-3" {
		t.Errorf("both axes: %q", both[0])
	}
	if same := Mirror(in, false, false, 100, 50); &same[0] != &in[0] {
		t.Error("no mirror should return input")
	}
}

func TestAirAssistCommand(t *testing.T) {
	d := Design{Layers: []Layer{{Op: "cut", Paths: [][]Point{{{0, 0}, {10, 0}}}}}}
	for cmd, want := range map[string]string{"": "M8", "M8": "M8", "M7": "M7"} {
		p := Preset{Cut: Op{Power: 50, Speed: 300, Passes: 1}, Score: Op{Passes: 1}, Engrave: Op{Passes: 1}, MaxS: 1000, AirAssist: true, AirAssistCmd: cmd}
		out, err := Generate(d, p)
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(strings.Join(out, "\n"), "\n"+want) {
			t.Errorf("cmd %q: want %s in %v", cmd, want, out)
		}
	}
}

func TestWhitespaceSpeed(t *testing.T) {
	r := &Raster{Width: 3, Height: 1, PixelSize: 1, Data: []byte{255, 0, 255}}
	p := Preset{Engrave: Op{Power: 50, Speed: 1000, Passes: 1}, MaxS: 1000, WhitespaceSpeed: 5000}
	out, err := Generate(Design{Raster: r}, p)
	if err != nil {
		t.Fatal(err)
	}
	s := strings.Join(out, "\n")
	if !strings.Contains(s, "S0 F5000") || !strings.Contains(s, "F1000") {
		t.Errorf("expected fast blank runs and engrave speed restored:\n%s", s)
	}
	p.WhitespaceSpeed = 0
	out, _ = Generate(Design{Raster: r}, p)
	if strings.Contains(strings.Join(out, "\n"), "F5000") {
		t.Error("whitespace speed should be off")
	}
}

func TestOffOperationsAreSkipped(t *testing.T) {
	d := Design{Layers: []Layer{
		{Op: "cut", Paths: [][]Point{{{0, 0}, {10, 0}, {10, 10}}}},
		{Op: "engrave", Paths: [][]Point{{{20, 20}, {30, 20}}}},
	}}
	p := Preset{Cut: Op{Power: 100, Speed: 300, Passes: 1, Off: true}, Score: Op{Power: 30, Speed: 1500, Passes: 1}, MaxS: 1000, TravelSpeed: 6000}
	lines, err := Generate(d, p)
	if err != nil {
		t.Fatal(err)
	}
	if src := strings.Join(lines, "\n"); strings.Contains(src, "G0 X0 Y0") || !strings.Contains(src, "G0 X20 Y20") {
		t.Fatalf("cut should be skipped, engrave kept:\n%s", src)
	}
	p.Score.Off = true
	if _, err := Generate(d, p); err == nil {
		t.Fatal("expected an error when everything is off")
	}
}

func gridPreset() Preset {
	return Preset{MaxS: 1000, TravelSpeed: 6000, LineInterval: 0.1,
		Cut: Op{Power: 100, Speed: 200, Passes: 2}, Score: Op{Power: 35, Speed: 3000, Passes: 1}}
}

func TestTestGrid(t *testing.T) {
	p := gridPreset()
	for mode, sections := range map[string]int{"engrave": 1, "cut": 1, "both": 2} {
		g, err := NewTestGrid(mode, p)
		if err != nil || len(g.Sections) != sections || g.Round != 1 {
			t.Fatalf("%s: %v %d", mode, err, len(g.Sections))
		}
		for _, s := range g.Sections {
			if len(s.Cells) != 25 || s.Cols != 5 || s.Rows != 5 {
				t.Fatalf("%s: %d cells", mode, len(s.Cells))
			}
			top, bottom := s.Cells[20].Speed, s.Cells[0].Speed // top row is the slowest
			if top >= bottom {
				t.Fatalf("%s %s: speeds %v..%v", mode, s.Mode, top, bottom)
			}
			if s.Mode == "engrave" && (s.Cells[0].Power != 5 || s.Cells[2].Power != 35 || s.Cells[4].Power != 65 || s.Cells[12].Speed != 3000) {
				t.Fatalf("engrave not centred on the material: %+v", s.Cells[:5])
			}
			if s.Mode == "cut" && (s.ColAxis != "passes" || s.Cells[0].Passes != 1 || s.Cells[4].Passes != 5 || s.Cells[0].Power != 100 || s.Cells[12].Speed != 200) {
				t.Fatalf("cut not centred on the material: %+v", s.Cells[:5])
			}
		}
		w, h := g.Size()
		if w > 95 || h > 45 {
			t.Fatalf("%s: board %v x %v mm is not small", mode, w, h)
		}
		if len(g.Labels) == 0 {
			t.Fatalf("%s: no label strokes", mode)
		}
		for _, st := range g.Labels {
			for _, q := range st {
				if q.X < -0.01 || q.Y < -0.01 || q.X > w+0.01 || q.Y > h+0.01 {
					t.Fatalf("%s: label point %+v outside %v x %v", mode, q, w, h)
				}
			}
		}
		lines := g.Generate(p)
		a := Analyze(lines, 6000)
		if a.Bounds.MinX < -0.01 || a.Bounds.MinY < -0.01 || a.Bounds.MaxX > w+0.01 || a.Bounds.MaxY > h+0.01 {
			t.Fatalf("%s: bounds %+v exceed %v x %v", mode, a.Bounds, w, h)
		}
		if a.Bounds.MaxY < h-4 {
			t.Fatalf("%s: labels missing, bounds %+v", mode, a.Bounds)
		}
	}
	if g, _ := NewTestGrid("both", p); g.Sections[0].Mode != "cut" {
		t.Fatalf("both layout: %+v", g.Sections[0].Mode)
	}
	if _, err := NewTestGrid("x", p); err == nil {
		t.Fatal("expected error")
	}
}

func TestTestGridLimits(t *testing.T) {
	p := gridPreset()
	p.Score.Power = 90 // near the top: the window slides down instead of passing 100 %
	g, _ := NewTestGrid("engrave", p)
	if c := g.Sections[0].Cells; c[4].Power != 100 || c[0].Power != 40 {
		t.Fatalf("powers not kept within 100 %%: %v..%v", c[0].Power, c[4].Power)
	}
	p.Cut.Passes = 9
	g, _ = NewTestGrid("cut", p)
	if c := g.Sections[0].Cells; c[0].Passes != 7 || c[4].Passes != 11 {
		t.Fatalf("passes %v..%v", c[0].Passes, c[4].Passes)
	}
}

func TestRefineTestGrid(t *testing.T) {
	g, _ := NewTestGrid("engrave", gridPreset())
	s := g.Sections[0]
	// A square in the middle: both steps halve, the pick is the centre of the next round.
	spec, err := g.Refine(0, 1*5+2) // row 1, column 2
	if err != nil {
		t.Fatal(err)
	}
	if spec.PowerStep != 8 || spec.SpeedRatio >= s.SpeedRatio || spec.Power != s.Cells[7].Power || spec.Speed != s.Cells[7].Speed {
		t.Fatalf("refine: %+v", spec)
	}
	next := BuildTestGrid([]SectionSpec{spec}, 2)
	if c := next.Sections[0].Cells; c[12].Power != spec.Power || c[12].Speed != spec.Speed || c[1].Power-c[0].Power != 8 {
		t.Fatalf("next round not centred or not finer: %+v", c[:3])
	}
	if next.Round != 2 || next.Mode != "engrave" {
		t.Fatalf("round %d mode %s", next.Round, next.Mode)
	}
	// A square on the right edge, below 100 %: the power step stays so the range reaches past it.
	spec, _ = g.Refine(0, 4)
	if spec.PowerStep != s.PowerStep {
		t.Fatalf("edge: power step %v changed", spec.PowerStep)
	}
	// 100 % cannot be passed: refine as usual.
	p := gridPreset()
	p.Score.Power = 90
	top, _ := NewTestGrid("engrave", p)
	if spec, _ = top.Refine(0, 4); spec.PowerStep >= top.Sections[0].PowerStep {
		t.Fatalf("at 100 %% the step should halve, got %v", spec.PowerStep)
	}
	// Cut: passes stay whole numbers and the picked count is the centre.
	cg, _ := NewTestGrid("cut", gridPreset())
	spec, _ = cg.Refine(0, 4) // 5 passes, the right edge
	next = BuildTestGrid([]SectionSpec{spec}, 2)
	if c := next.Sections[0].Cells; c[0].Passes != 3 || c[4].Passes != 7 {
		t.Fatalf("cut passes %v..%v", c[0].Passes, c[4].Passes)
	}
	if _, err := g.Refine(3, 0); err == nil {
		t.Fatal("expected an error for a missing grid")
	}
	if _, err := g.Refine(0, 99); err == nil {
		t.Fatal("expected an error for a missing square")
	}
}

// The preview marks squares as burned by the share of lines streamed, so the marks must sit exactly on
// the end of each square in the program, in burn order, with the labels between engrave and cut squares.
func TestTestGridMarks(t *testing.T) {
	g, _ := NewTestGrid("both", gridPreset())
	lines, marks, labels := g.GenerateMarked(gridPreset())
	if len(marks) != 50 {
		t.Fatalf("%d marks", len(marks))
	}
	n := float64(len(lines))
	at := func(f float64) int { return int(math.Round(f * n)) }
	prev := 0
	for i, m := range marks {
		end := at(m)
		if math.Abs(float64(end)-m*n) > 1e-6 || end <= prev {
			t.Fatalf("mark %d = %v is not a line boundary after %d", i, m, prev)
		}
		if lines[end-1] != "S0" {
			t.Fatalf("square %d does not end at its last line: %q", i, lines[end-1])
		}
		if end < len(lines) && i != 24 && !strings.HasPrefix(lines[end], "M4 S0") && i != 49 {
			t.Fatalf("square %d is not followed by the next square: %q", i, lines[end])
		}
		prev = end
	}
	// Engrave squares first (the right grid of a both board), then the labels, then the cut squares.
	if l := at(labels); !(at(marks[24]) < l && l < at(marks[25])) {
		t.Fatalf("labels at %d, not between squares 24 (%d) and 25 (%d)", l, at(marks[24]), at(marks[25]))
	}
	// Engrave squares are nearly all of the program, so a uniform square index would run far ahead of it.
	if marks[24] < 0.8 {
		t.Fatalf("engrave squares end at %v of the lines", marks[24])
	}
}

func TestTestGridLabelSettings(t *testing.T) {
	p := gridPreset()
	g, _ := NewTestGrid("engrave", p)
	has := func(lines []string, want string) bool {
		for _, l := range lines {
			if l == want {
				return true
			}
		}
		return false
	}
	if l := g.Generate(p); !has(l, "G1 F3000 S400") {
		t.Fatal("labels should burn at 40 % and 3000 mm/min by default")
	}
	g2, err := g.WithLabels(60, 2000)
	if err != nil {
		t.Fatal(err)
	}
	l := g2.Generate(p)
	if !has(l, "G1 F2000 S600") || has(l, "G1 F3000 S400") {
		t.Fatal("labels should burn at the set power and speed")
	}
	for _, bad := range [][2]float64{{150, 2000}, {-5, 2000}, {50, 5}, {50, 99999}} {
		if _, err := g.WithLabels(bad[0], bad[1]); err == nil {
			t.Fatalf("label settings %v should be refused", bad)
		}
	}
	// The next round is labelled like the one before.
	n, _ := g2.Next(0, 12)
	if n.LabelPower != 60 || n.LabelSpeed != 2000 {
		t.Fatalf("next round labels: %v %v", n.LabelPower, n.LabelSpeed)
	}
}
