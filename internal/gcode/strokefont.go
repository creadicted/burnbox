package gcode

import "strings"

// A minimal single-stroke font for burned labels: digits and the capitals the
// test grids need. Glyph coordinates are on a 2 × 4 grid (x across, y up).
var strokeGlyphs = map[rune][][][2]float64{
	'0': {{{0, 1}, {0, 3}, {1, 4}, {2, 3}, {2, 1}, {1, 0}, {0, 1}}},
	'1': {{{0, 3}, {1, 4}, {1, 0}}},
	'2': {{{0, 3}, {1, 4}, {2, 3}, {2, 2}, {0, 0}, {2, 0}}},
	'3': {{{0, 4}, {2, 4}, {2, 0}, {0, 0}}, {{0, 2}, {2, 2}}},
	'4': {{{0, 4}, {0, 2}, {2, 2}}, {{2, 4}, {2, 0}}},
	'5': {{{2, 4}, {0, 4}, {0, 2}, {2, 2}, {2, 0}, {0, 0}}},
	'6': {{{2, 4}, {0, 4}, {0, 0}, {2, 0}, {2, 2}, {0, 2}}},
	'7': {{{0, 4}, {2, 4}, {1, 0}}},
	'8': {{{0, 0}, {2, 0}, {2, 4}, {0, 4}, {0, 0}}, {{0, 2}, {2, 2}}},
	'9': {{{0, 0}, {2, 0}, {2, 4}, {0, 4}, {0, 2}, {2, 2}}},
	'.': {{{0.8, 0}, {1.2, 0}, {1.2, 0.5}, {0.8, 0.5}, {0.8, 0}}},
	'A': {{{0, 0}, {0, 3}, {1, 4}, {2, 3}, {2, 0}}, {{0, 2}, {2, 2}}},
	'C': {{{2, 4}, {0, 4}, {0, 0}, {2, 0}}},
	'D': {{{0, 0}, {0, 4}, {1, 4}, {2, 3}, {2, 1}, {1, 0}, {0, 0}}},
	'E': {{{2, 4}, {0, 4}, {0, 0}, {2, 0}}, {{0, 2}, {1.5, 2}}},
	'G': {{{2, 4}, {0, 4}, {0, 0}, {2, 0}, {2, 2}, {1, 2}}},
	'I': {{{0, 4}, {2, 4}}, {{1, 4}, {1, 0}}, {{0, 0}, {2, 0}}},
	'N': {{{0, 0}, {0, 4}, {2, 0}, {2, 4}}},
	'O': {{{0, 1}, {0, 3}, {1, 4}, {2, 3}, {2, 1}, {1, 0}, {0, 1}}},
	'P': {{{0, 0}, {0, 4}, {2, 4}, {2, 2}, {0, 2}}},
	'R': {{{0, 0}, {0, 4}, {2, 4}, {2, 2}, {0, 2}}, {{1, 2}, {2, 0}}},
	'S': {{{2, 4}, {0, 4}, {0, 2}, {2, 2}, {2, 0}, {0, 0}}},
	'T': {{{0, 4}, {2, 4}}, {{1, 4}, {1, 0}}},
	'U': {{{0, 4}, {0, 0}, {2, 0}, {2, 4}}},
	'V': {{{0, 4}, {1, 0}, {2, 4}}},
	'W': {{{0, 4}, {0.5, 0}, {1, 2.5}, {1.5, 0}, {2, 4}}},
	'X': {{{0, 0}, {2, 4}}, {{0, 4}, {2, 0}}},
}

// Character box of height h: width 0.6 h, advance 0.95 h.
const (
	glyphWidth   = 0.6
	glyphAdvance = 0.95
)

// TextWidth is the length of s drawn at height h, in mm.
func TextWidth(s string, h float64) float64 {
	n := len([]rune(s))
	if n == 0 {
		return 0
	}
	return float64(n-1)*glyphAdvance*h + glyphWidth*h
}

// TextStrokes returns the polylines that draw s (case-insensitive, unknown
// characters are blank) with its lower-left corner at (x, y). With rotate the
// text reads bottom to top, running up from (x, y), its letters standing in the
// h mm to the left of x.
func TextStrokes(s string, x, y, h float64, rotate bool) [][]Point {
	var out [][]Point
	for i, r := range []rune(strings.ToUpper(s)) {
		ox := float64(i) * glyphAdvance * h
		for _, st := range strokeGlyphs[r] {
			line := make([]Point, len(st))
			for j, q := range st {
				u, v := ox+q[0]/2*glyphWidth*h, q[1]/4*h
				if rotate {
					line[j] = Point{X: x - v, Y: y + u}
				} else {
					line[j] = Point{X: x + u, Y: y + v}
				}
			}
			out = append(out, line)
		}
	}
	return out
}
