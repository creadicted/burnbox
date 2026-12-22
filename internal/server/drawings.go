package server

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

// Drawings are SVG files stored next to the config (<config dir>/drawings),
// each with a small JSON sidecar holding its name and timestamps. SVG is the
// format on purpose: the UI already turns SVG into burnable operations by
// colour, and every file opens in Inkscape.

const maxDrawing = 16 << 20

type Drawing struct {
	ID       string    `json:"id"`
	Name     string    `json:"name"`
	Size     int64     `json:"size"`
	Created  time.Time `json:"created"`
	Modified time.Time `json:"modified"`
}

type drawingMeta struct {
	Name     string    `json:"name"`
	Created  time.Time `json:"created"`
	Modified time.Time `json:"modified"`
}

var (
	drawingID   = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,80}$`)
	slugJunk    = regexp.MustCompile(`[^a-z0-9]+`)
	unsafeSVG   = regexp.MustCompile(`(?i)<\s*(script|foreignObject|iframe|embed|object)\b|\son[a-z]+\s*=|javascript:`)
	externalRef = regexp.MustCompile(`(?i)(?:xlink:)?href\s*=\s*["']\s*(?:https?:|//|file:|ftp:)`)
)

func (s *Server) drawingsDir() string { return filepath.Join(filepath.Dir(s.cfgPath), "drawings") }

// checkSVG makes sure a body is an SVG document that is safe to serve back
// and parse in the browser.
func checkSVG(b []byte) error {
	if len(bytes.TrimSpace(b)) == 0 {
		return errors.New("empty file")
	}
	if unsafeSVG.Match(b) || externalRef.Match(b) {
		return errors.New("the SVG contains scripts or external references")
	}
	dec := xml.NewDecoder(bytes.NewReader(b))
	dec.Strict = false
	dec.CharsetReader = func(_ string, in io.Reader) (io.Reader, error) { return in, nil }
	for {
		t, err := dec.Token()
		if err != nil {
			return errors.New("not an SVG file")
		}
		if se, ok := t.(xml.StartElement); ok {
			if se.Name.Local != "svg" {
				return errors.New("not an SVG file")
			}
			return nil
		}
	}
}

func cleanName(n string) string {
	n = strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(n), ".svg"))
	if n == "" {
		n = "Drawing"
	}
	if r := []rune(n); len(r) > 80 {
		n = string(r[:80])
	}
	return n
}

func newDrawingID(name string) string {
	slug := strings.Trim(slugJunk.ReplaceAllString(strings.ToLower(name), "-"), "-")
	if len(slug) > 40 {
		slug = strings.Trim(slug[:40], "-")
	}
	if slug == "" {
		slug = "drawing"
	}
	var r [3]byte
	rand.Read(r[:])
	return slug + "-" + hex.EncodeToString(r[:])
}

// writeAtomic writes through a temp file so a power cut leaves the old file.
func writeAtomic(path string, b []byte) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), ".tmp-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(b); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

func (s *Server) readDrawing(id string) (Drawing, error) {
	d := Drawing{ID: id}
	st, err := os.Stat(filepath.Join(s.drawingsDir(), id+".svg"))
	if err != nil {
		return d, err
	}
	d.Size, d.Name, d.Created, d.Modified = st.Size(), id, st.ModTime(), st.ModTime()
	if b, err := os.ReadFile(filepath.Join(s.drawingsDir(), id+".json")); err == nil {
		var m drawingMeta
		if json.Unmarshal(b, &m) == nil {
			if m.Name != "" {
				d.Name = m.Name
			}
			if !m.Created.IsZero() {
				d.Created = m.Created
			}
			if !m.Modified.IsZero() {
				d.Modified = m.Modified
			}
		}
	}
	return d, nil
}

func (s *Server) saveMeta(d Drawing) error {
	b, _ := json.Marshal(drawingMeta{Name: d.Name, Created: d.Created, Modified: d.Modified})
	return writeAtomic(filepath.Join(s.drawingsDir(), d.ID+".json"), b)
}

// drawingFromPath validates the {id} of a request.
func drawingFromPath(w http.ResponseWriter, r *http.Request) (string, bool) {
	id := r.PathValue("id")
	if !drawingID.MatchString(id) {
		fail(w, 400, errors.New("bad drawing id"))
		return "", false
	}
	return id, true
}

func (s *Server) listDrawings(w http.ResponseWriter, r *http.Request) {
	s.drawMu.Lock()
	defer s.drawMu.Unlock()
	out := []Drawing{}
	files, err := os.ReadDir(s.drawingsDir())
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		fail(w, 500, err)
		return
	}
	for _, f := range files {
		id, ok := strings.CutSuffix(f.Name(), ".svg")
		if !ok || !drawingID.MatchString(id) {
			continue
		}
		if d, err := s.readDrawing(id); err == nil {
			out = append(out, d)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Modified.After(out[j].Modified) })
	writeJSON(w, out)
}

// getDrawing serves the SVG itself; ?download=1 makes the browser save it.
func (s *Server) getDrawing(w http.ResponseWriter, r *http.Request) {
	id, ok := drawingFromPath(w, r)
	if !ok {
		return
	}
	s.drawMu.Lock()
	defer s.drawMu.Unlock()
	b, err := os.ReadFile(filepath.Join(s.drawingsDir(), id+".svg"))
	if err != nil {
		fail(w, 404, errors.New("drawing not found"))
		return
	}
	h := w.Header()
	h.Set("Content-Type", "image/svg+xml")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src data:")
	if r.URL.Query().Get("download") != "" {
		d, _ := s.readDrawing(id)
		file := strings.Trim(slugJunk.ReplaceAllString(strings.ToLower(d.Name), "-"), "-")
		if file == "" {
			file = id
		}
		h.Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s.svg"`, file))
	}
	w.Write(b)
}

func readSVGBody(w http.ResponseWriter, r *http.Request) ([]byte, bool) {
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxDrawing))
	if err == nil {
		err = checkSVG(b)
	}
	if err != nil {
		fail(w, 400, err)
		return nil, false
	}
	return b, true
}

// postDrawing creates a drawing from an SVG body; the name comes from ?name=.
func (s *Server) postDrawing(w http.ResponseWriter, r *http.Request) {
	b, ok := readSVGBody(w, r)
	if !ok {
		return
	}
	name := cleanName(r.URL.Query().Get("name"))
	now := time.Now().UTC()
	d := Drawing{ID: newDrawingID(name), Name: name, Created: now, Modified: now}
	s.drawMu.Lock()
	defer s.drawMu.Unlock()
	if err := os.MkdirAll(s.drawingsDir(), 0o755); err != nil {
		fail(w, 500, err)
		return
	}
	if err := writeAtomic(filepath.Join(s.drawingsDir(), d.ID+".svg"), b); err != nil {
		fail(w, 500, err)
		return
	}
	if err := s.saveMeta(d); err != nil {
		fail(w, 500, err)
		return
	}
	d.Size = int64(len(b))
	w.WriteHeader(201)
	writeJSON(w, d)
}

// putDrawing replaces the SVG of an existing drawing.
func (s *Server) putDrawing(w http.ResponseWriter, r *http.Request) {
	id, ok := drawingFromPath(w, r)
	if !ok {
		return
	}
	b, ok := readSVGBody(w, r)
	if !ok {
		return
	}
	s.drawMu.Lock()
	defer s.drawMu.Unlock()
	d, err := s.readDrawing(id)
	if err != nil {
		fail(w, 404, errors.New("drawing not found"))
		return
	}
	if err := writeAtomic(filepath.Join(s.drawingsDir(), id+".svg"), b); err != nil {
		fail(w, 500, err)
		return
	}
	d.Modified, d.Size = time.Now().UTC(), int64(len(b))
	if err := s.saveMeta(d); err != nil {
		fail(w, 500, err)
		return
	}
	writeJSON(w, d)
}

// patchDrawing renames a drawing.
func (s *Server) patchDrawing(w http.ResponseWriter, r *http.Request) {
	id, ok := drawingFromPath(w, r)
	if !ok {
		return
	}
	var in struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&in); err != nil || strings.TrimSpace(in.Name) == "" {
		fail(w, 400, errors.New("name is required"))
		return
	}
	s.drawMu.Lock()
	defer s.drawMu.Unlock()
	d, err := s.readDrawing(id)
	if err != nil {
		fail(w, 404, errors.New("drawing not found"))
		return
	}
	d.Name = cleanName(in.Name)
	if err := s.saveMeta(d); err != nil {
		fail(w, 500, err)
		return
	}
	writeJSON(w, d)
}

func (s *Server) deleteDrawing(w http.ResponseWriter, r *http.Request) {
	id, ok := drawingFromPath(w, r)
	if !ok {
		return
	}
	s.drawMu.Lock()
	defer s.drawMu.Unlock()
	if err := os.Remove(filepath.Join(s.drawingsDir(), id+".svg")); err != nil {
		fail(w, 404, errors.New("drawing not found"))
		return
	}
	os.Remove(filepath.Join(s.drawingsDir(), id+".json"))
	w.WriteHeader(204)
}
