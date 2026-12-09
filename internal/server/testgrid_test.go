package server

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/konrad/burnbox/internal/gcode"
	"github.com/konrad/burnbox/internal/grbl"
)

func gridServer(t *testing.T, bedW, bedH float64) http.Handler {
	t.Helper()
	cfg := DefaultConfig()
	cfg.MigratePresets()
	cfg.BedWidth, cfg.BedHeight, cfg.BedFromController = bedW, bedH, false
	return New(cfg, t.TempDir()+"/burnbox.json", grbl.New(nil)).Handler()
}

func postJSON(t *testing.T, h http.Handler, path string, body any) (int, Job) {
	t.Helper()
	b, _ := json.Marshal(body)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("POST", path, bytes.NewReader(b)))
	var j Job
	json.Unmarshal(rec.Body.Bytes(), &j)
	return rec.Code, j
}

// Rounds go to the right of each other, wrap to a row below when the row is full,
// and stop with an error when the bed is full.
func TestTestGridRoundsAreLaidOutOnTheBed(t *testing.T) {
	h := gridServer(t, 100, 100) // room for two 42 mm boards in a row, two rows
	code, j := postJSON(t, h, "/api/testgrid", map[string]any{"mode": "engrave", "origin": map[string]float64{"x": 0, "y": 0}})
	if code != 200 || j.Grid == nil || j.Grid.Round != 1 {
		t.Fatalf("round 1: %d %+v", code, j.Grid)
	}
	w, ht := j.Grid.Width, j.Grid.Height
	first := j.Offset

	code, j = postJSON(t, h, "/api/testgrid/refine", map[string]int{"section": 0, "square": 12})
	if code != 200 || j.Grid.Round != 2 || len(j.Grid.Sections) != 1 {
		t.Fatalf("round 2: %d", code)
	}
	if j.Offset.X != first.X+w+gcode.BoardGap || j.Offset.Y != first.Y {
		t.Fatalf("round 2 at %+v, want right of %+v", j.Offset, first)
	}

	code, j = postJSON(t, h, "/api/testgrid/refine", map[string]int{"section": 0, "square": 12})
	if code != 200 || j.Grid.Round != 3 {
		t.Fatalf("round 3: %d", code)
	}
	if j.Offset.X != first.X || j.Offset.Y != first.Y+ht+gcode.BoardGap {
		t.Fatalf("round 3 at %+v, want a new row behind %+v", j.Offset, first)
	}

	// Fill the second row, then there is no room left.
	postJSON(t, h, "/api/testgrid/refine", map[string]int{"section": 0, "square": 12})
	if code, _ = postJSON(t, h, "/api/testgrid/refine", map[string]int{"section": 0, "square": 12}); code != 400 {
		t.Fatalf("a full bed should be refused, got %d", code)
	}
}

func TestRefineNeedsATestGrid(t *testing.T) {
	h := gridServer(t, 300, 200)
	if code, _ := postJSON(t, h, "/api/testgrid/refine", map[string]int{"section": 0, "square": 0}); code != 400 {
		t.Fatalf("got %d", code)
	}
}

// A new session started with Next goes after the boards on the bed, not over them.
func TestNewSessionGoesAfterTheLastBoard(t *testing.T) {
	h := gridServer(t, 300, 200)
	_, first := postJSON(t, h, "/api/testgrid", map[string]any{"mode": "engrave", "origin": map[string]float64{"x": 10, "y": 10}})
	code, j := postJSON(t, h, "/api/testgrid", map[string]any{"mode": "cut", "next": true})
	if code != 200 || j.Grid.Round != 1 || j.Grid.Mode != "cut" {
		t.Fatalf("new session: %d %+v", code, j.Grid)
	}
	if j.Offset.X != first.Offset.X+first.Grid.Width+gcode.BoardGap || j.Offset.Y != first.Offset.Y {
		t.Fatalf("new session at %+v, after %+v", j.Offset, first.Offset)
	}
}

func TestCustomTestGridCanBeLoadedPreviewedAndRefined(t *testing.T) {
	h := gridServer(t, 300, 200)
	spec := gcode.CustomSpec{Mode: "cut", Power: 50, Speed: 600, Passes: 2,
		Cols: gcode.AxisSpec{Param: "power", Step: 10, Below: 2, Above: 2},
		Rows: gcode.AxisSpec{Param: "passes", Step: 1, Below: 1, Above: 1}}

	if code, _ := postJSON(t, h, "/api/testgrid/custom", spec); code != 200 {
		t.Fatalf("preview: %d", code)
	}
	bad := spec
	bad.Cols.Above = 20
	if code, _ := postJSON(t, h, "/api/testgrid/custom", bad); code != 400 {
		t.Fatalf("a grid with too many squares should be refused, got %d", code)
	}

	code, j := postJSON(t, h, "/api/testgrid", map[string]any{"custom": spec, "origin": map[string]float64{"x": 10, "y": 10}})
	if code != 200 || j.Grid == nil || j.Grid.Sections[0].Cols != 5 || j.Grid.Sections[0].Rows != 3 {
		t.Fatalf("custom grid: %d %+v", code, j.Grid)
	}
	code, j = postJSON(t, h, "/api/testgrid/refine", map[string]int{"section": 0, "square": 7})
	if code != 200 || j.Grid.Round != 2 || j.Grid.Sections[0].Custom == nil {
		t.Fatalf("refine of a custom grid: %d", code)
	}
}

func TestLabelSettingsAreKeptThroughTheRounds(t *testing.T) {
	h := gridServer(t, 300, 200)
	code, j := postJSON(t, h, "/api/testgrid", map[string]any{"mode": "engrave", "origin": map[string]float64{"x": 10, "y": 10}, "label": map[string]float64{"power": 55, "speed": 1800}})
	if code != 200 || j.Grid.LabelPower != 55 || j.Grid.LabelSpeed != 1800 {
		t.Fatalf("labels: %d %+v", code, j.Grid)
	}
	_, j = postJSON(t, h, "/api/testgrid/refine", map[string]int{"section": 0, "square": 12})
	if j.Grid.LabelPower != 55 || j.Grid.LabelSpeed != 1800 {
		t.Fatalf("round 2 labels: %v %v", j.Grid.LabelPower, j.Grid.LabelSpeed)
	}
	if code, _ = postJSON(t, h, "/api/testgrid", map[string]any{"mode": "engrave", "label": map[string]float64{"power": 500, "speed": 1800}}); code != 400 {
		t.Fatalf("label power over 100 should be refused, got %d", code)
	}
}
