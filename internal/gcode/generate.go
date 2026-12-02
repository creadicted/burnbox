package gcode

import (
	"fmt"
	"math"
	"sort"
	"strings"
)

// Op is one operation of the fixed material preset.
type Op struct {
	Power  float64 `json:"power"`  // percent of max power
	Speed  float64 `json:"speed"`  // mm/min
	Passes int     `json:"passes"` // >= 1
	// Off marks an operation the material cannot do (no cut on slate).
	// Generate skips it.
	Off bool `json:"off,omitempty"`
}

// Ops are the three operations of a material.
type Ops struct {
	Cut     Op `json:"cut"`
	Score   Op `json:"score"`
	Engrave Op `json:"engrave"`
}

// Preset is the single parameter set the tool works with.
type Preset struct {
	Name         string  `json:"name"`
	Cut          Op      `json:"cut"`          // vector paths marked as cut
	Score        Op      `json:"score"`        // vector paths marked as engrave (line engraving)
	Engrave      Op      `json:"engrave"`      // raster image engraving
	LineInterval float64 `json:"lineInterval"` // mm between raster lines
	Overscan     float64 `json:"overscan"`     // mm the head runs past each raster line
	AirAssist    bool    `json:"airAssist"`    // switch M8/M9
	MaxS         float64 `json:"maxS"`         // GRBL $30, S value for 100 %
	TravelSpeed  float64 `json:"travelSpeed"`  // mm/min, for estimates
	// Look and notes of a material in the picker.
	Category string `json:"category,omitempty"` // Wood, Plastic, Paper and leather, Stone and metal, Custom
	Color    string `json:"color,omitempty"`    // bed colour while previewing the material
	Grain    bool   `json:"grain,omitempty"`    // draw wood grain
	Dark     bool   `json:"dark,omitempty"`     // dark material: light grid
	Note     string `json:"note,omitempty"`
	Starting bool   `json:"starting,omitempty"` // a seeded starting value, not yet tuned
	// Device settings filled in at runtime, not part of the saved material.
	AirAssistCmd    string  `json:"-"` // "M7" or "M8" (default)
	WhitespaceSpeed float64 `json:"-"` // mm/min through blank raster runs when faster than the engrave speed, 0 = off
}

// Ops returns the three operations of the preset.
func (p Preset) Ops() Ops { return Ops{Cut: p.Cut, Score: p.Score, Engrave: p.Engrave} }

// WithOps returns the preset with its operations replaced.
func (p Preset) WithOps(o Ops) Preset {
	p.Cut, p.Score, p.Engrave = o.Cut, o.Score, o.Engrave
	return p
}

func (p Preset) airOn() string {
	if p.AirAssistCmd == "M7" {
		return "M7"
	}
	return "M8"
}

// Layer is a set of vector paths for one operation, in mm with Y up.
type Layer struct {
	Op    string    `json:"op"` // "cut" or "engrave"
	Paths [][]Point `json:"paths"`
}

// Raster is a dithered bitmap. Pixels are square with side Preset.LineInterval
// unless PixelSize is set. Data holds one byte per pixel, row 0 at the top,
// 0 = laser off, 255 = full engrave power.
type Raster struct {
	X         float64 `json:"x"` // bottom-left corner in mm
	Y         float64 `json:"y"`
	Width     int     `json:"width"`
	Height    int     `json:"height"`
	PixelSize float64 `json:"pixelSize"`
	Data      []byte  `json:"data"`
}

// Design is what the UI sends: vector layers and an optional raster image.
type Design struct {
	Name   string  `json:"name"`
	Layers []Layer `json:"layers"`
	Raster *Raster `json:"raster,omitempty"`
}

// Sequence returns the design with its vector paths in the order Generate
// burns them (per operation), so a preview can show progress along them.
func (d Design) Sequence() Design {
	out := Design{Name: d.Name, Raster: d.Raster, Layers: []Layer{}}
	for _, opName := range []string{"engrave", "cut"} {
		var paths [][]Point
		for _, l := range d.Layers {
			if l.Op == opName {
				for _, pa := range l.Paths {
					if len(pa) > 1 {
						paths = append(paths, pa)
					}
				}
			}
		}
		if len(paths) > 0 {
			out.Layers = append(out.Layers, Layer{Op: opName, Paths: Order(paths)})
		}
	}
	return out
}

func (p Preset) s(op Op, frac float64) string {
	return Num(math.Round(op.Power / 100 * p.MaxS * frac))
}

// Generate turns a design into GRBL laser G-code. Order: raster engrave,
// line engrave, then cuts, inner contours before outer ones, so a part never
// drops out before everything on it is done.
func Generate(d Design, p Preset) ([]string, error) {
	if p.MaxS <= 0 {
		p.MaxS = 1000
	}
	out := []string{"G21", "G90", "M5", "G0 F" + Num(p.TravelSpeed)}
	if p.AirAssist {
		out = append(out, p.airOn())
	}
	empty := true
	if r := d.Raster; r != nil && r.Width > 0 && r.Height > 0 && !p.Engrave.Off {
		if len(r.Data) != r.Width*r.Height {
			return nil, fmt.Errorf("raster data has %d bytes, want %d", len(r.Data), r.Width*r.Height)
		}
		for pass := 0; pass < max(1, p.Engrave.Passes); pass++ {
			out = append(out, raster(r, p)...)
		}
		empty = false
	}
	for _, opName := range []string{"engrave", "cut"} {
		var paths [][]Point
		for _, l := range d.Layers {
			if l.Op == opName {
				for _, pa := range l.Paths {
					if len(pa) > 1 {
						paths = append(paths, pa)
					}
				}
			}
		}
		if len(paths) == 0 {
			continue
		}
		op := p.Score
		if opName == "cut" {
			op = p.Cut
		}
		if op.Off {
			continue
		}
		empty = false
		paths = Order(paths)
		for pass := 0; pass < max(1, op.Passes); pass++ {
			out = append(out, fmt.Sprintf("M4 S0 ; %s pass %d", opName, pass+1))
			for _, pa := range paths {
				out = append(out, "G0 X"+Num(pa[0].X)+" Y"+Num(pa[0].Y))
				out = append(out, "G1 F"+Num(op.Speed)+" S"+p.s(op, 1))
				for _, pt := range pa[1:] {
					out = append(out, "G1 X"+Num(pt.X)+" Y"+Num(pt.Y))
				}
				out = append(out, "S0")
			}
		}
	}
	if empty {
		return nil, fmt.Errorf("design is empty, or every operation in it is switched off for this material")
	}
	out = append(out, "M5")
	if p.AirAssist {
		out = append(out, "M9")
	}
	return Clean(strings.Join(out, "\n")), nil
}

// rasterRun is one constant-power run of a raster line. Blank runs go at the
// whitespace speed when that is faster than the engrave speed; the next
// burning run switches back (the engrave speed is re-sent after each blank).
func (p Preset) rasterRun(op Op, x string, v byte) string {
	fast := p.WhitespaceSpeed > op.Speed
	switch {
	case v == 0 && fast:
		return "G1 " + x + " S0 F" + Num(p.WhitespaceSpeed)
	case fast:
		return "G1 " + x + " S" + p.s(op, float64(v)/255) + " F" + Num(op.Speed)
	}
	return "G1 " + x + " S" + p.s(op, float64(v)/255)
}

func raster(r *Raster, p Preset) []string {
	px := r.PixelSize
	if px <= 0 {
		px = p.LineInterval
	}
	op := p.Engrave
	out := []string{"M4 S0 ; raster engrave", "G1 F" + Num(op.Speed)}
	ltr := true
	for row := 0; row < r.Height; row++ {
		line := r.Data[row*r.Width : (row+1)*r.Width]
		first, last := -1, -1
		for i, v := range line {
			if v > 0 {
				if first < 0 {
					first = i
				}
				last = i
			}
		}
		if first < 0 {
			continue
		}
		y := r.Y + (float64(r.Height-row)-0.5)*px
		x := func(col int) float64 { return r.X + float64(col)*px }
		if ltr {
			out = append(out, "G0 X"+Num(x(first)-p.Overscan)+" Y"+Num(y), "G1 X"+Num(x(first))+" S0")
			for i := first; i <= last; {
				j := i
				for j <= last && line[j] == line[i] {
					j++
				}
				out = append(out, p.rasterRun(op, "X"+Num(x(j)), line[i]))
				i = j
			}
			out = append(out, "G1 X"+Num(x(last+1)+p.Overscan)+" S0")
		} else {
			out = append(out, "G0 X"+Num(x(last+1)+p.Overscan)+" Y"+Num(y), "G1 X"+Num(x(last+1))+" S0")
			for i := last; i >= first; {
				j := i
				for j >= first && line[j] == line[i] {
					j--
				}
				out = append(out, p.rasterRun(op, "X"+Num(x(j+1)), line[i]))
				i = j
			}
			out = append(out, "G1 X"+Num(x(first)-p.Overscan)+" S0")
		}
		ltr = !ltr
	}
	return out
}

// Order puts nested paths before the paths that contain them, then picks the
// nearest next path to keep travel short.
func Order(paths [][]Point) [][]Point {
	type item struct {
		pts   []Point
		b     Bounds
		depth int
	}
	items := make([]*item, len(paths))
	for i, pa := range paths {
		b := emptyBounds()
		for _, pt := range pa {
			b.add(pt)
		}
		items[i] = &item{pts: pa, b: b}
	}
	for _, a := range items {
		for _, o := range items {
			if a != o && o.b.MinX <= a.b.MinX && o.b.MinY <= a.b.MinY && o.b.MaxX >= a.b.MaxX && o.b.MaxY >= a.b.MaxY &&
				(o.b.Width()*o.b.Height() > a.b.Width()*a.b.Height()) {
				a.depth++
			}
		}
	}
	sort.SliceStable(items, func(i, j int) bool { return items[i].depth > items[j].depth })
	var out [][]Point
	pos := Point{}
	for start := 0; start < len(items); {
		end := start
		for end < len(items) && items[end].depth == items[start].depth {
			end++
		}
		group := items[start:end]
		used := make([]bool, len(group))
		for range group {
			best, bestD, rev := -1, math.Inf(1), false
			for k, it := range group {
				if used[k] {
					continue
				}
				d0 := math.Hypot(it.pts[0].X-pos.X, it.pts[0].Y-pos.Y)
				last := it.pts[len(it.pts)-1]
				d1 := math.Hypot(last.X-pos.X, last.Y-pos.Y)
				if d0 < bestD {
					best, bestD, rev = k, d0, false
				}
				if d1 < bestD {
					best, bestD, rev = k, d1, true
				}
			}
			used[best] = true
			pts := group[best].pts
			if rev {
				r := make([]Point, len(pts))
				for i := range pts {
					r[i] = pts[len(pts)-1-i]
				}
				pts = r
			}
			out = append(out, pts)
			pos = pts[len(pts)-1]
		}
		start = end
	}
	return out
}
