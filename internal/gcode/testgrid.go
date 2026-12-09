package gcode

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// Test grid squares are 5 mm with 1.5 mm gaps, five across and five down.
const (
	GridCell = 5.0
	GridGap  = 1.5
	// BoardGap is the space left between two boards of one test session.
	BoardGap = 4.0

	gridSteps    = 5    // squares across and down
	gridLeft     = 11.0 // mm left of a grid for the speed numbers and label
	gridTop      = 11.5 // mm above a grid for the numbers, the axis name and the title
	gridSections = 8.0  // mm between the two grids of a "both" board
	numHeight    = 2.0  // mm, numbers
	titleHeight  = 2.5  // mm, titles and axis names

	// Labels are burned lightly, whatever the grid squares use, unless the grid says otherwise.
	DefaultLabelPower = 40.0   // %
	DefaultLabelSpeed = 3000.0 // mm/min

	// Limits of the values a grid walks through.
	minPower, maxPower = 5.0, 100.0
	minSpeed, maxSpeed = 30.0, 18000.0 // mm/min
	maxPasses          = 20

	// The first round covers a wide range around the material's values; every later round
	// halves the step (or keeps it, to reach past an edge of the last round).
	startPowerStep  = 15.0
	startSpeedRatio = 1.6
	minPowerStep    = 1.0
	minSpeedRatio   = 1.04
)

// GridCellSpec is the setting one square of a test grid is burned with.
type GridCellSpec struct {
	Power  float64 `json:"power"`
	Speed  float64 `json:"speed"` // mm/min
	Passes int     `json:"passes"`
}

// GridSection is one grid of squares on the board: Cells[row*Cols+col], row 0
// at the front (lowest Y, fastest speed), column 0 at the left (lowest power
// or fewest passes). X and Y are the lower-left corner of the first square on
// the board.
type GridSection struct {
	Mode       string         `json:"mode"`    // engrave or cut
	ColAxis    string         `json:"colAxis"` // what changes across: power, speed or passes ("" when nothing does)
	RowAxis    string         `json:"rowAxis"` // what changes up the rows: speed for the standard grids ("" when nothing does)
	Cols       int            `json:"cols"`
	Rows       int            `json:"rows"`
	X          float64        `json:"x"`
	Y          float64        `json:"y"`
	PowerStep  float64        `json:"powerStep"`  // % between columns (engrave)
	SpeedRatio float64        `json:"speedRatio"` // factor between rows
	Cells      []GridCellSpec `json:"cells"`
	// Custom is what a user-defined grid was built from, so a refined round can be built from it.
	Custom *CustomSpec `json:"custom,omitempty"`
	// CustomStart is what round 1 of that custom test was built from, so Start over can begin it again.
	CustomStart *CustomSpec `json:"customStart,omitempty"`
}

// TestGrid is a board of one or two grids of test squares with burned labels.
// A test session is a series of boards (rounds): each one zooms in on the
// square picked from the one before.
type TestGrid struct {
	Mode     string        `json:"mode"` // engrave, cut or both
	Round    int           `json:"round"`
	Cell     float64       `json:"cell"`
	Gap      float64       `json:"gap"`
	Width    float64       `json:"width"`
	Height   float64       `json:"height"`
	RowX     float64       `json:"rowX"` // bed X where a row of boards starts, to wrap back to
	Sections []GridSection `json:"sections"`
	Labels   [][]Point     `json:"labels"` // stroke polylines of the titles, axis names and numbers
	// LabelPower (%) and LabelSpeed (mm/min) burn the labels; 0 means the defaults.
	LabelPower float64 `json:"labelPower"`
	LabelSpeed float64 `json:"labelSpeed"`
	// Progress[i] is how far through the program square i (in burn order) is finished, LabelsDone the labels: 0 to 1 of its lines.
	Progress   []float64 `json:"progress,omitempty"`
	LabelsDone float64   `json:"labelsDone,omitempty"`
}

// SectionSpec says what one grid of a board is built around.
type SectionSpec struct {
	Mode       string  // engrave or cut
	Power      float64 // %: the middle column of an engrave grid, the fixed power of a cut grid
	Speed      float64 // mm/min, the middle row
	Passes     int     // the middle column of a cut grid
	PowerStep  float64 // % between engrave columns
	SpeedRatio float64 // factor between rows
}

// StartSpecs returns the first round for a mode: wide steps centred on the
// material's own engrave lines and cut settings.
func StartSpecs(mode string, p Preset) ([]SectionSpec, error) {
	cut := SectionSpec{Mode: "cut", Power: orDefault(p.Cut.Power, 100), Speed: orDefault(p.Cut.Speed, 200), Passes: max(p.Cut.Passes, 1), SpeedRatio: startSpeedRatio}
	eng := SectionSpec{Mode: "engrave", Power: orDefault(p.Score.Power, 35), Speed: orDefault(p.Score.Speed, 3000), Passes: 1, PowerStep: startPowerStep, SpeedRatio: startSpeedRatio}
	switch mode {
	case "engrave":
		return []SectionSpec{eng}, nil
	case "cut":
		return []SectionSpec{cut}, nil
	case "both":
		return []SectionSpec{cut, eng}, nil
	}
	return nil, fmt.Errorf("mode must be engrave, cut or both")
}

func orDefault(v, d float64) float64 {
	if v <= 0 {
		return d
	}
	return v
}

// NewTestGrid returns the first round for a mode, centred on the preset.
func NewTestGrid(mode string, p Preset) (TestGrid, error) {
	specs, err := StartSpecs(mode, p)
	if err != nil {
		return TestGrid{}, err
	}
	g := BuildTestGrid(specs, 1)
	g.Mode = mode
	return g, nil
}

// BuildTestGrid lays out one grid per spec side by side (the cut grid left of
// the engrave grid) and returns the board.
func BuildTestGrid(specs []SectionSpec, round int) TestGrid {
	g := TestGrid{Mode: specs[0].Mode, Round: round, Cell: GridCell, Gap: GridGap}
	if len(specs) > 1 {
		g.Mode = "both"
	}
	for _, sp := range specs {
		g.Sections = append(g.Sections, buildSection(sp, 0))
	}
	g.place()
	return g
}

// secW and secH are the size of the squares of a section in mm.
func (g TestGrid) secW(s GridSection) float64 {
	return float64(s.Cols)*g.Cell + float64(s.Cols-1)*g.Gap
}
func (g TestGrid) secH(s GridSection) float64 {
	return float64(s.Rows)*g.Cell + float64(s.Rows-1)*g.Gap
}

func (g TestGrid) title(s GridSection) string {
	return strings.ToUpper(s.Mode) + " " + strconv.Itoa(max(g.Round, 1))
}

// place puts the grids side by side, sizes the board to hold them with their labels, and lays out the labels.
func (g *TestGrid) place() {
	x, h := 0.0, 0.0
	for i := range g.Sections {
		s := &g.Sections[i]
		s.X = x + gridLeft
		w := math.Max(g.secW(*s), TextWidth(g.title(*s), titleHeight))
		if s.ColAxis != "" {
			w = math.Max(w, TextWidth(axisName(s.ColAxis), titleHeight))
		}
		side := g.secH(*s)
		if s.RowAxis != "" {
			side = math.Max(side, TextWidth(axisName(s.RowAxis), titleHeight))
		}
		x += gridLeft + w + gridSections
		h = math.Max(h, side)
	}
	g.Width = x - gridSections
	g.Height = gridTop + h
	g.Labels = g.labelStrokes()
}

// axisName is what is burned over a column or beside a row of a varying setting.
func axisName(axis string) string { return strings.ToUpper(axis) }

// axisLabel is the number burned for a square's value of an axis: percent, speed in mm/s or passes.
func axisLabel(axis string, c GridCellSpec) string {
	switch axis {
	case "power":
		return strconv.FormatFloat(math.Round(c.Power*10)/10, 'f', -1, 64)
	case "passes":
		return strconv.Itoa(c.Passes)
	}
	return speedLabel(c.Speed)
}

func buildSection(sp SectionSpec, x float64) GridSection {
	s := GridSection{Mode: sp.Mode, ColAxis: "power", RowAxis: "speed", Cols: gridSteps, Rows: gridSteps, X: x, PowerStep: sp.PowerStep, SpeedRatio: sp.SpeedRatio}
	var powers [gridSteps]float64
	var passes [gridSteps]int
	if sp.Mode == "cut" {
		s.ColAxis = "passes"
		start := min(max(sp.Passes-gridSteps/2, 1), maxPasses-gridSteps+1)
		for c := range passes {
			passes[c] = start + c
			powers[c] = sp.Power
		}
	} else {
		start := window(sp.Power, sp.PowerStep, minPower, maxPower, false)
		for c := range powers {
			powers[c] = math.Round(start + float64(c)*sp.PowerStep)
			passes[c] = 1
		}
	}
	// Front row is the fastest: the middle speed times the ratio, down to the middle over the ratio, two steps each way.
	top := window(sp.Speed, sp.SpeedRatio, minSpeed, maxSpeed, true) // the slowest speed
	for r := 0; r < gridSteps; r++ {
		speed := math.Round(top*math.Pow(sp.SpeedRatio, float64(gridSteps-1-r))/10) * 10
		for c := 0; c < gridSteps; c++ {
			s.Cells = append(s.Cells, GridCellSpec{Power: powers[c], Speed: speed, Passes: passes[c]})
		}
	}
	return s
}

// window returns the first value of gridSteps values around centre that are
// step apart (linear, or by a factor when geometric), moved to stay inside
// [lo, hi].
func window(centre, step, lo, hi float64, geometric bool) float64 {
	if geometric {
		first := centre / (step * step)
		if first*math.Pow(step, gridSteps-1) > hi {
			first = hi / math.Pow(step, gridSteps-1)
		}
		return math.Max(first, lo)
	}
	first := centre - float64(gridSteps/2)*step
	if first+float64(gridSteps-1)*step > hi {
		first = hi - float64(gridSteps-1)*step
	}
	return math.Max(first, lo)
}

// Refine returns the spec for the next round around square i of a section:
// per axis the step halves, unless the square sits on the edge of the grid
// with room beyond it, then the step stays and the range moves over it.
func (g TestGrid) Refine(section, i int) (SectionSpec, error) {
	if section < 0 || section >= len(g.Sections) {
		return SectionSpec{}, fmt.Errorf("no such grid")
	}
	s := g.Sections[section]
	if i < 0 || i >= len(s.Cells) {
		return SectionSpec{}, fmt.Errorf("no such square")
	}
	c, col, row := s.Cells[i], i%s.Cols, i/s.Cols
	sp := SectionSpec{Mode: s.Mode, Power: c.Power, Speed: c.Speed, Passes: c.Passes, PowerStep: s.PowerStep, SpeedRatio: s.SpeedRatio}
	if s.Mode == "engrave" {
		edge := col == 0 && c.Power > minPower || col == s.Cols-1 && c.Power < maxPower
		if !edge {
			sp.PowerStep = math.Max(math.Round(s.PowerStep/2), minPowerStep)
		}
	}
	edge := row == 0 && c.Speed < maxSpeed || row == s.Rows-1 && c.Speed > minSpeed
	if !edge {
		sp.SpeedRatio = math.Max(math.Sqrt(s.SpeedRatio), minSpeedRatio)
	}
	return sp, nil
}

// WithLabels sets how the labels are burned: power in % and speed in mm/min; 0 keeps the defaults.
func (g TestGrid) WithLabels(power, speed float64) (TestGrid, error) {
	if power != 0 && (power < customMinPower || power > customMaxPower) {
		return g, fmt.Errorf("label power must be %s to %s %%", Num(customMinPower), Num(customMaxPower))
	}
	if speed != 0 && (speed < minSpeed || speed > maxSpeed) {
		return g, fmt.Errorf("label speed must be %s to %s mm/min", Num(minSpeed), Num(maxSpeed))
	}
	g.LabelPower, g.LabelSpeed = power, speed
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
	lines, _, _ := g.GenerateMarked(p)
	return lines
}

// GenerateMarked is Generate plus how far through the program (0 to 1, as the
// share of its lines) each square is finished, in burn order (engrave squares,
// then cut squares), and the labels. The preview uses it to show what has been
// burned while the streamer reports lines: squares differ a lot in size.
func (g TestGrid) GenerateMarked(p Preset) (lines []string, squares []float64, labels float64) {
	if p.MaxS <= 0 {
		p.MaxS = 1000
	}
	out := []string{"G21", "G90", "M5", "G0 F" + Num(p.TravelSpeed)}
	if p.AirAssist {
		out = append(out, p.airOn())
	}
	var ends []int // line count at the end of each square
	var labelEnd int
	n := 0
	for _, mode := range []string{"engrave", "label", "cut"} {
		if mode == "label" {
			out = append(out, g.labels(p)...)
			labelEnd = len(out)
			continue
		}
		for _, s := range g.Sections {
			if s.Mode == mode {
				body, rel := g.squares(s, p, &n)
				base := len(out)
				out = append(out, body...)
				for _, r := range rel {
					ends = append(ends, base+r)
				}
			}
		}
	}
	out = append(out, "M5")
	if p.AirAssist {
		out = append(out, "M9")
	}
	// Every generated line has content, so cleaning (which drops comments and blanks) keeps the count.
	total := float64(len(out))
	for _, e := range ends {
		squares = append(squares, float64(e)/total)
	}
	return Clean(strings.Join(out, "\n")), squares, float64(labelEnd) / total
}

// squares burns the squares of a section; ends[i] is the number of lines after square i.
func (g TestGrid) squares(sec GridSection, p Preset, n *int) (out []string, ends []int) {
	interval := math.Max(p.LineInterval, 0.05)
	for i, c := range sec.Cells {
		o := g.Origin(sec, i)
		s := Num(math.Round(c.Power / 100 * p.MaxS))
		*n++
		out = append(out, fmt.Sprintf("M4 S0 ; square %d", *n))
		if sec.Mode == "engrave" {
			for pass := 0; pass < max(c.Passes, 1); pass++ {
				ltr := true
				for y := interval / 2; y < g.Cell; y += interval {
					x0, x1 := o.X, o.X+g.Cell
					if !ltr {
						x0, x1 = x1, x0
					}
					out = append(out, "G0 X"+Num(x0)+" Y"+Num(o.Y+y), "G1 F"+Num(c.Speed)+" S"+s, "G1 X"+Num(x1), "S0")
					ltr = !ltr
				}
			}
			ends = append(ends, len(out))
			continue
		}
		for pass := 0; pass < c.Passes; pass++ {
			out = append(out, "G0 X"+Num(o.X)+" Y"+Num(o.Y), "G1 F"+Num(c.Speed)+" S"+s,
				"G1 X"+Num(o.X+g.Cell)+" Y"+Num(o.Y), "G1 X"+Num(o.X+g.Cell)+" Y"+Num(o.Y+g.Cell),
				"G1 X"+Num(o.X)+" Y"+Num(o.Y+g.Cell), "G1 X"+Num(o.X)+" Y"+Num(o.Y), "S0")
		}
		ends = append(ends, len(out))
	}
	return out, ends
}

// speedLabel is a speed in mm/s as burned next to a row: whole numbers from 10 mm/s up, one decimal below.
func speedLabel(mmPerMin float64) string {
	v := mmPerMin / 60
	if v >= 10 {
		return strconv.Itoa(int(math.Round(v)))
	}
	return strconv.FormatFloat(math.Round(v*10)/10, 'f', -1, 64)
}

// labelStrokes lays out the titles, axis names and the numbers of the varying settings.
func (g TestGrid) labelStrokes() [][]Point {
	pitch := g.Cell + g.Gap
	var strokes [][]Point
	for _, s := range g.Sections {
		w, h := g.secW(s), g.secH(s)
		top := s.Y + h
		strokes = append(strokes, TextStrokes(g.title(s), s.X, top+8.5, titleHeight, false)...)
		if s.ColAxis != "" {
			name := axisName(s.ColAxis)
			strokes = append(strokes, TextStrokes(name, s.X+math.Max(0, (w-TextWidth(name, titleHeight))/2), top+5, titleHeight, false)...)
			for c := 0; c < s.Cols; c++ {
				t := axisLabel(s.ColAxis, s.Cells[c])
				strokes = append(strokes, TextStrokes(t, s.X+float64(c)*pitch+(g.Cell-TextWidth(t, numHeight))/2, top+1.5, numHeight, false)...)
			}
		}
		if s.RowAxis != "" {
			name := axisName(s.RowAxis)
			strokes = append(strokes, TextStrokes(name, s.X-gridLeft+titleHeight, s.Y+math.Max(0, (h-TextWidth(name, titleHeight))/2), titleHeight, true)...)
			for r := 0; r < s.Rows; r++ {
				t := axisLabel(s.RowAxis, s.Cells[r*s.Cols])
				strokes = append(strokes, TextStrokes(t, s.X-2-TextWidth(t, numHeight), s.Y+float64(r)*pitch+(g.Cell-numHeight)/2, numHeight, false)...)
			}
		}
	}
	return strokes
}

// labels burns the label strokes.
func (g TestGrid) labels(p Preset) []string {
	power, speed := g.LabelPower, g.LabelSpeed
	if power <= 0 {
		power = DefaultLabelPower
	}
	if speed <= 0 {
		speed = DefaultLabelSpeed
	}
	s := Num(math.Round(power / 100 * p.MaxS))
	out := []string{"M4 S0 ; labels"}
	for _, st := range g.labelStrokes() {
		out = append(out, "G0 X"+Num(st[0].X)+" Y"+Num(st[0].Y), "G1 F"+Num(speed)+" S"+s)
		for _, q := range st[1:] {
			out = append(out, "G1 X"+Num(q.X)+" Y"+Num(q.Y))
		}
		out = append(out, "S0")
	}
	return out
}
