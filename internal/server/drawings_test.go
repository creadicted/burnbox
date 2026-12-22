package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	"github.com/konrad/burnbox/internal/grbl"
)

const okSVG = `<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="10mm" height="10mm"><rect width="5" height="5" stroke="red"/></svg>`

func drawingServer(t *testing.T) (http.Handler, string) {
	dir := t.TempDir()
	cfg := filepath.Join(dir, "burnbox.json")
	return New(DefaultConfig(), cfg, grbl.New(nil)).Handler(), dir
}

func do(h http.Handler, method, url, body string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(method, url, strings.NewReader(body)))
	return w
}

func TestDrawingsLifecycle(t *testing.T) {
	h, _ := drawingServer(t)
	if w := do(h, "GET", "/api/drawings", ""); strings.TrimSpace(w.Body.String()) != "[]" {
		t.Fatalf("empty list: %q", w.Body.String())
	}
	w := do(h, "POST", "/api/drawings?name=My+Box.svg", okSVG)
	if w.Code != 201 {
		t.Fatalf("create: %d %s", w.Code, w.Body)
	}
	var d Drawing
	json.Unmarshal(w.Body.Bytes(), &d)
	if d.Name != "My Box" || !strings.HasPrefix(d.ID, "my-box-") {
		t.Fatalf("drawing: %+v", d)
	}
	if w := do(h, "GET", "/api/drawings/"+d.ID, ""); w.Body.String() != okSVG || w.Header().Get("Content-Type") != "image/svg+xml" {
		t.Fatalf("get: %q", w.Body)
	}
	if w := do(h, "GET", "/api/drawings/"+d.ID+"?download=1", ""); !strings.Contains(w.Header().Get("Content-Disposition"), "my-box.svg") {
		t.Fatalf("download: %v", w.Header())
	}
	newer := strings.Replace(okSVG, "5", "6", 1)
	if w := do(h, "PUT", "/api/drawings/"+d.ID, newer); w.Code != 200 {
		t.Fatalf("put: %d %s", w.Code, w.Body)
	}
	if w := do(h, "GET", "/api/drawings/"+d.ID, ""); w.Body.String() != newer {
		t.Fatal("overwrite lost")
	}
	if w := do(h, "PATCH", "/api/drawings/"+d.ID, `{"name":"Renamed"}`); w.Code != 200 || !strings.Contains(w.Body.String(), "Renamed") {
		t.Fatalf("rename: %d %s", w.Code, w.Body)
	}
	if w := do(h, "GET", "/api/drawings", ""); !strings.Contains(w.Body.String(), "Renamed") {
		t.Fatalf("list: %s", w.Body)
	}
	if w := do(h, "DELETE", "/api/drawings/"+d.ID, ""); w.Code != 204 {
		t.Fatalf("delete: %d", w.Code)
	}
	if w := do(h, "GET", "/api/drawings/"+d.ID, ""); w.Code != 404 {
		t.Fatalf("after delete: %d", w.Code)
	}
}

func TestDrawingsRejectBadInput(t *testing.T) {
	h, _ := drawingServer(t)
	for name, body := range map[string]string{
		"script":   `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`,
		"onload":   `<svg xmlns="http://www.w3.org/2000/svg" onload="x()"></svg>`,
		"external": `<svg xmlns="http://www.w3.org/2000/svg"><image href="http://evil/x.png"/></svg>`,
		"html":     `<html><body/></html>`,
		"empty":    ``,
		"text":     `hello`,
	} {
		if w := do(h, "POST", "/api/drawings?name=x", body); w.Code != 400 {
			t.Errorf("%s accepted: %d", name, w.Code)
		}
	}
}

func TestDrawingsIDsCannotEscape(t *testing.T) {
	h, _ := drawingServer(t)
	for _, id := range []string{"..", "..%2F..%2Fburnbox", "a.b", "A", "x%2Fy"} {
		for _, m := range []string{"GET", "PUT", "PATCH", "DELETE"} {
			if w := do(h, m, "/api/drawings/"+id, okSVG); w.Code/100 == 2 {
				t.Errorf("%s %s: %d", m, id, w.Code)
			}
		}
	}
}
