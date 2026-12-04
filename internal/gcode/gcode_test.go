package gcode

import (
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

func TestTestGrid(t *testing.T) {
	for mode, sections := range map[string]int{"engrave": 1, "cut": 1, "both": 2} {
		g, err := NewTestGrid(mode)
		if err != nil || len(g.Sections) != sections {
			t.Fatalf("%s: %v %d", mode, err, len(g.Sections))
		}
		for _, s := range g.Sections {
			if len(s.Cells) != 100 || s.Cells[0].Power != 10 || s.Cells[9].Power != 100 || s.Cells[0].Passes != 1 {
				t.Fatalf("%s: bad cells %+v", mode, s.Cells[:2])
			}
			top, bottom := s.Cells[90].Speed, s.Cells[0].Speed // top row is the slowest
			if s.Mode == "engrave" && (top != 1500 || bottom != 15000) || s.Mode == "cut" && (top != 120 || bottom != 1200) {
				t.Fatalf("%s %s: speeds %v..%v", mode, s.Mode, top, bottom)
			}
		}
		w, h := g.Size()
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
		lines := g.Generate(Preset{MaxS: 1000, TravelSpeed: 6000, LineInterval: 0.1})
		a := Analyze(lines, 6000)
		if a.Bounds.MinX < -0.01 || a.Bounds.MinY < -0.01 || a.Bounds.MaxX > w+0.01 || a.Bounds.MaxY > h+0.01 {
			t.Fatalf("%s: bounds %+v exceed %v x %v", mode, a.Bounds, w, h)
		}
		if a.Bounds.MaxY < h-4 {
			t.Fatalf("%s: labels missing, bounds %+v", mode, a.Bounds)
		}
	}
	if g, _ := NewTestGrid("both"); g.Sections[0].Mode != "cut" || g.Width > 300 {
		t.Fatalf("both layout: %+v", g.Sections[0].Mode)
	}
	if _, err := NewTestGrid("x"); err == nil {
		t.Fatal("expected error")
	}
}
