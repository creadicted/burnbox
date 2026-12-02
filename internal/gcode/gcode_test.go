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
	p := Preset{Cut: Op{100, 300, 1}, Score: Op{30, 1500, 1}, MaxS: 1000, TravelSpeed: 6000}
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
	p := Preset{Engrave: Op{50, 3000, 1}, MaxS: 1000, Overscan: 2, LineInterval: 1}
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
