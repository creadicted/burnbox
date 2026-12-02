// Package gcode analyses, translates and generates the small subset of
// G-code that a GRBL laser needs.
package gcode

import (
	"math"
	"regexp"
	"strconv"
	"strings"
)

type Point struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type Bounds struct {
	MinX  float64 `json:"minX"`
	MinY  float64 `json:"minY"`
	MaxX  float64 `json:"maxX"`
	MaxY  float64 `json:"maxY"`
	Empty bool    `json:"empty"`
}

func emptyBounds() Bounds {
	return Bounds{MinX: math.Inf(1), MinY: math.Inf(1), MaxX: math.Inf(-1), MaxY: math.Inf(-1), Empty: true}
}

func (b *Bounds) add(p Point) {
	b.MinX = math.Min(b.MinX, p.X)
	b.MinY = math.Min(b.MinY, p.Y)
	b.MaxX = math.Max(b.MaxX, p.X)
	b.MaxY = math.Max(b.MaxY, p.Y)
	b.Empty = false
}

func (b Bounds) Width() float64  { return b.MaxX - b.MinX }
func (b Bounds) Height() float64 { return b.MaxY - b.MinY }

// Shift returns the bounds moved by d.
func (b Bounds) Shift(d Point) Bounds {
	if b.Empty {
		return b
	}
	return Bounds{MinX: b.MinX + d.X, MinY: b.MinY + d.Y, MaxX: b.MaxX + d.X, MaxY: b.MaxY + d.Y}
}

// Analysis describes a G-code program for preview and sanity checks.
type Analysis struct {
	Cuts       [][]Point `json:"cuts"`       // polylines where the laser fires
	Bounds     Bounds    `json:"bounds"`     // bounds of the cut moves
	Extent     Bounds    `json:"extent"`     // bounds of every move, travel included
	CutLength  float64   `json:"cutLength"`  // mm
	EstSeconds float64   `json:"estSeconds"` // rough runtime
	Lines      int       `json:"lines"`
}

var wordRe = regexp.MustCompile(`([A-Z])\s*([-+]?(?:\d+\.?\d*|\.\d+))`)

// Clean strips comments and whitespace, upper-cases and drops empty lines.
func Clean(src string) []string {
	var out []string
	for _, raw := range strings.Split(src, "\n") {
		l := raw
		if i := strings.IndexByte(l, ';'); i >= 0 {
			l = l[:i]
		}
		for {
			i := strings.IndexByte(l, '(')
			if i < 0 {
				break
			}
			j := strings.IndexByte(l[i:], ')')
			if j < 0 {
				l = l[:i]
				break
			}
			l = l[:i] + l[i+j+1:]
		}
		l = strings.ToUpper(strings.TrimSpace(l))
		if l == "" || l == "%" {
			continue
		}
		out = append(out, l)
	}
	return out
}

type word struct {
	letter byte
	value  float64
}

func words(line string) []word {
	var ws []word
	for _, m := range wordRe.FindAllStringSubmatch(line, -1) {
		v, err := strconv.ParseFloat(m[2], 64)
		if err != nil {
			continue
		}
		ws = append(ws, word{m[1][0], v})
	}
	return ws
}

// Analyze walks the program and collects the laser-on path for preview.
// rapidFeed (mm/min) is used to estimate G0 travel time.
func Analyze(lines []string, rapidFeed float64) Analysis {
	a := Analysis{Bounds: emptyBounds(), Extent: emptyBounds(), Lines: len(lines)}
	abs, inch, laser := true, false, false
	mode := 0
	var pos Point
	feed, power := 1000.0, 0.0
	var cur []Point
	flush := func() {
		if len(cur) > 1 {
			a.Cuts = append(a.Cuts, cur)
		}
		cur = nil
	}
	for _, l := range lines {
		if strings.HasPrefix(l, "$") {
			continue
		}
		var x, y, i, j *float64
		for _, w := range words(l) {
			v := w.value
			switch w.letter {
			case 'G':
				switch v {
				case 0, 1, 2, 3:
					mode = int(v)
				case 20:
					inch = true
				case 21:
					inch = false
				case 90:
					abs = true
				case 91:
					abs = false
				}
			case 'M':
				switch v {
				case 3, 4:
					laser = true
				case 5, 2, 30:
					laser = false
				}
			case 'S':
				power = v
			case 'F':
				feed = v
				if inch {
					feed *= 25.4
				}
			case 'X', 'Y', 'I', 'J':
				vv := v
				if inch {
					vv *= 25.4
				}
				switch w.letter {
				case 'X':
					x = &vv
				case 'Y':
					y = &vv
				case 'I':
					i = &vv
				case 'J':
					j = &vv
				}
			}
		}
		if x == nil && y == nil {
			continue
		}
		target := pos
		if x != nil {
			if abs {
				target.X = *x
			} else {
				target.X += *x
			}
		}
		if y != nil {
			if abs {
				target.Y = *y
			} else {
				target.Y += *y
			}
		}
		var seg []Point
		if (mode == 2 || mode == 3) && (i != nil || j != nil) {
			c := pos
			if i != nil {
				c.X += *i
			}
			if j != nil {
				c.Y += *j
			}
			seg = arc(pos, target, c, mode == 2)
		} else {
			seg = []Point{target}
		}
		dist := 0.0
		prev := pos
		for _, p := range seg {
			a.Extent.add(p)
			dist += math.Hypot(p.X-prev.X, p.Y-prev.Y)
			prev = p
		}
		if mode == 0 {
			a.EstSeconds += dist / rapidFeed * 60
		} else if feed > 0 {
			a.EstSeconds += dist / feed * 60
		}
		cutting := mode != 0 && laser && power > 0
		if cutting {
			if len(cur) == 0 {
				cur = append(cur, pos)
				a.Bounds.add(pos)
			}
			for _, p := range seg {
				cur = append(cur, p)
				a.Bounds.add(p)
			}
			a.CutLength += dist
		} else {
			flush()
		}
		pos = target
	}
	flush()
	if a.Bounds.Empty {
		a.Bounds = Bounds{Empty: true}
	}
	if a.Extent.Empty {
		a.Extent = Bounds{Empty: true}
	}
	return a
}

func arc(from, to, c Point, cw bool) []Point {
	r := math.Hypot(from.X-c.X, from.Y-c.Y)
	a0 := math.Atan2(from.Y-c.Y, from.X-c.X)
	a1 := math.Atan2(to.Y-c.Y, to.X-c.X)
	sweep := a1 - a0
	if cw && sweep >= 0 {
		sweep -= 2 * math.Pi
	} else if !cw && sweep <= 0 {
		sweep += 2 * math.Pi
	}
	n := int(math.Ceil(math.Abs(sweep) * r / 0.5))
	if n < 2 {
		n = 2
	}
	pts := make([]Point, 0, n)
	for k := 1; k < n; k++ {
		a := a0 + sweep*float64(k)/float64(n)
		pts = append(pts, Point{c.X + r*math.Cos(a), c.Y + r*math.Sin(a)})
	}
	return append(pts, to)
}

var xyRe = regexp.MustCompile(`([XY])\s*([-+]?(?:\d+\.?\d*|\.\d+))`)

// Translate moves every absolute X/Y coordinate by d. Relative moves,
// settings ($) and coordinate-system commands (G10/G28/G30/G53/G92) are kept as they are.
func Translate(lines []string, d Point) []string {
	if d.X == 0 && d.Y == 0 {
		return lines
	}
	out := make([]string, len(lines))
	abs := true
	for n, l := range lines {
		out[n] = l
		if strings.HasPrefix(l, "$") {
			continue
		}
		skip := false
		for _, w := range words(l) {
			if w.letter != 'G' {
				continue
			}
			switch w.value {
			case 90:
				abs = true
			case 91:
				abs = false
			case 10, 28, 30, 53, 92:
				skip = true
			}
		}
		if !abs || skip {
			continue
		}
		out[n] = xyRe.ReplaceAllStringFunc(l, func(m string) string {
			sub := xyRe.FindStringSubmatch(m)
			v, _ := strconv.ParseFloat(sub[2], 64)
			if sub[1] == "X" {
				v += d.X
			} else {
				v += d.Y
			}
			return sub[1] + Num(v)
		})
	}
	return out
}

// Num formats a coordinate compactly.
func Num(v float64) string {
	s := strconv.FormatFloat(v, 'f', 3, 64)
	s = strings.TrimRight(strings.TrimRight(s, "0"), ".")
	if s == "-0" || s == "" {
		return "0"
	}
	return s
}
