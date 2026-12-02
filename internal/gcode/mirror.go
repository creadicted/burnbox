package gcode

import (
	"regexp"
	"strconv"
	"strings"
)

var (
	coordRe = regexp.MustCompile(`([XYIJxyij])\s*([-+]?(?:\d+\.?\d*|\.\d+))`)
	arcRe   = regexp.MustCompile(`G0*([23])(?:\.0*)?([^\d.]|$)`)
)

// Mirror converts a program from bed space (X0 Y0 at the front-left corner,
// Y toward the back) to machine space for a laser whose X0 Y0 sits at another
// corner: fx mirrors X across the work area width w, fy mirrors Y across the
// height h (both in mm). Absolute coordinates become w-x / h-y, relative
// moves and arc centre offsets (I/J) change sign, and arc directions swap
// when exactly one axis is mirrored. Settings ($) and G10/G28/G30/G53/G92
// lines are left alone.
func Mirror(lines []string, fx, fy bool, w, h float64) []string {
	if !fx && !fy {
		return lines
	}
	out := make([]string, len(lines))
	abs, inch := true, false
	arc := 0 // modal motion: 2 or 3 while G2/G3 is active, else 0
	for n, l := range lines {
		out[n] = l
		if strings.HasPrefix(l, "$") {
			continue
		}
		skip := false
		for _, wd := range words(l) {
			if wd.letter != 'G' {
				continue
			}
			switch wd.value {
			case 0, 1:
				arc = 0
			case 2:
				arc = 2
			case 3:
				arc = 3
			case 20:
				inch = true
			case 21:
				inch = false
			case 90:
				abs = true
			case 91:
				abs = false
			case 10, 28, 30, 53, 92:
				skip = true
			}
		}
		if skip {
			continue
		}
		width, height := w, h
		if inch {
			width, height = w/25.4, h/25.4
		}
		res := coordRe.ReplaceAllStringFunc(l, func(m string) string {
			sub := coordRe.FindStringSubmatch(m)
			v, _ := strconv.ParseFloat(sub[2], 64)
			letter := strings.ToUpper(sub[1])
			switch {
			case letter == "X" && fx:
				if abs {
					v = width - v
				} else {
					v = -v
				}
			case letter == "Y" && fy:
				if abs {
					v = height - v
				} else {
					v = -v
				}
			case letter == "I" && fx, letter == "J" && fy:
				v = -v
			default:
				return m
			}
			return letter + Num(v)
		})
		if arc != 0 && fx != fy && strings.ContainsAny(res, "XYIJ") {
			flipped := "G3"
			if arc == 3 {
				flipped = "G2"
			}
			if arcRe.MatchString(res) {
				res = arcRe.ReplaceAllString(res, flipped+"$2")
			} else {
				res = flipped + " " + res // modal arc without its own G word
			}
		}
		out[n] = res
	}
	return out
}
