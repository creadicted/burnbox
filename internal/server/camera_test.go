package server

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"
	"testing"
	"time"
)

func TestCameraCalibrationValidate(t *testing.T) {
	var none *CameraCalibration
	if err := none.validate(); err != nil {
		t.Fatalf("no calibration should be fine: %v", err)
	}
	ok := &CameraCalibration{Size: [2]float64{640, 480}, H: make([]float64, 9)}
	if err := ok.validate(); err != nil {
		t.Fatalf("valid calibration rejected: %v", err)
	}
	if err := (&CameraCalibration{Size: [2]float64{640, 480}, H: make([]float64, 8)}).validate(); err == nil {
		t.Fatal("short homography accepted")
	}
	if err := (&CameraCalibration{Size: [2]float64{0, 480}, H: make([]float64, 9)}).validate(); err == nil {
		t.Fatal("zero frame size accepted")
	}
}

func TestCameraCalibrationMatValidate(t *testing.T) {
	base := func() *CameraCalibration {
		return &CameraCalibration{
			Size: [2]float64{640, 480}, H: make([]float64, 9),
			Grid:   &CalibrationGrid{Cols: 30, Rows: 20, Pitch: 10, Dot: 6.15},
			Points: []CalibrationDot{{I: 0, J: 0, X: 10, Y: 20}, {I: 29, J: 19, X: 600, Y: 400}},
		}
	}
	if err := base().validate(); err != nil {
		t.Fatalf("valid mat rejected: %v", err)
	}
	bad := base()
	bad.Points[1].I = 30
	if bad.validate() == nil {
		t.Fatal("point outside the mat accepted")
	}
	bad = base()
	bad.Grid = nil
	if bad.validate() == nil {
		t.Fatal("points without a mat accepted")
	}
	bad = base()
	bad.Grid.Pitch = 0
	if bad.validate() == nil {
		t.Fatal("zero pitch accepted")
	}
}

func TestCalibrationProfiles(t *testing.T) {
	cal := CameraCalibration{Size: [2]float64{640, 480}, H: make([]float64, 9), RMS: 0.4}
	other := CameraCalibration{Size: [2]float64{640, 480}, H: make([]float64, 9), RMS: 0.9}

	// a calibration saved before profiles existed becomes the first, active profile
	old := CameraConfig{Device: "/dev/video0", Calibration: &cal}
	old.MigrateCalibration()
	if len(old.Calibrations) != 1 || old.ActiveCalibration != "default" || old.Calibration == nil || old.Calibrations[0].Source != "/dev/video0" {
		t.Fatalf("migration: %+v", old)
	}

	c := CameraConfig{
		Calibrations:      []CalibrationProfile{{ID: "a", Name: " Wide ", Calibration: cal}, {ID: "b", Name: "Narrow", Calibration: other}},
		ActiveCalibration: "b",
	}
	if err := c.validateCalibrations(); err != nil {
		t.Fatalf("valid profiles rejected: %v", err)
	}
	if c.Calibrations[0].Name != "Wide" {
		t.Fatalf("name not trimmed: %q", c.Calibrations[0].Name)
	}
	c.deriveCalibration()
	if c.Calibration == nil || c.Calibration.RMS != 0.9 {
		t.Fatalf("active profile not derived: %+v", c.Calibration)
	}
	c.ActiveCalibration = ""
	c.deriveCalibration()
	if c.Calibration != nil {
		t.Fatal("no active profile should mean no calibration")
	}

	for name, bad := range map[string]CameraConfig{
		"duplicate id":    {Calibrations: []CalibrationProfile{{ID: "a", Name: "x", Calibration: cal}, {ID: "a", Name: "y", Calibration: cal}}},
		"empty name":      {Calibrations: []CalibrationProfile{{ID: "a", Name: " ", Calibration: cal}}},
		"unknown active":  {Calibrations: []CalibrationProfile{{ID: "a", Name: "x", Calibration: cal}}, ActiveCalibration: "zzz"},
		"bad calibration": {Calibrations: []CalibrationProfile{{ID: "a", Name: "x", Calibration: CameraCalibration{}}}},
	} {
		if bad.validateCalibrations() == nil {
			t.Errorf("%s accepted", name)
		}
	}
}

func TestCameraConfigureKeepsStreamForUnrelatedChanges(t *testing.T) {
	c := newCamera(CameraConfig{Device: "/dev/video0"})
	stopped := 0
	c.stop = func() { stopped++ }

	// saving a calibration (or anything else that is not captured) leaves ffmpeg running
	cal := CameraConfig{Device: "/dev/video0", ActiveCalibration: "a", Calibrations: []CalibrationProfile{{ID: "a", Name: "x"}}}
	c.configure(cal)
	if stopped != 0 || c.stop == nil {
		t.Fatalf("stream was restarted by a calibration change (stopped=%d)", stopped)
	}
	if c.cfg.ActiveCalibration != "a" {
		t.Fatal("new configuration not stored")
	}

	// another device does restart it (nobody is watching here, so it stays stopped until someone subscribes)
	c.configure(CameraConfig{Device: "/dev/video2"})
	if stopped != 1 || c.stop != nil {
		t.Fatalf("device change should stop ffmpeg once (stopped=%d, stop set=%v)", stopped, c.stop != nil)
	}
}

func TestCameraRestartWaitsForPreviousCapture(t *testing.T) {
	c := newCamera(CameraConfig{Device: "/dev/video0"})
	var mu sync.Mutex
	var events []string
	rec := func(e string) { mu.Lock(); events = append(events, e); mu.Unlock() }
	started := make(chan string, 4)
	c.runFn = func(ctx context.Context, cfg CameraConfig) {
		name := fmt.Sprintf("w%d", cfg.Width)
		rec("start " + name)
		started <- name
		<-ctx.Done()
		time.Sleep(60 * time.Millisecond) // ffmpeg needs a moment to let go of the device
		rec("end " + name)
	}
	_, unsub, err := c.subscribe()
	if err != nil {
		t.Fatal(err)
	}
	defer unsub()
	wait := func() string {
		select {
		case n := <-started:
			return n
		case <-time.After(2 * time.Second):
			t.Fatal("capture did not start")
			return ""
		}
	}
	if wait() != "w0" {
		t.Fatal("first capture")
	}
	c.configure(CameraConfig{Device: "/dev/video0", Width: 640, Height: 480}) // same device, new size, someone watching
	if wait() != "w640" {
		t.Fatal("replacement capture")
	}
	mu.Lock()
	got := fmt.Sprint(events)
	mu.Unlock()
	if want := "[start w0 end w0 start w640]"; got != want {
		t.Fatalf("the replacement started before the old capture had exited: %s, want %s", got, want)
	}
	c.mu.Lock()
	c.stop()
	c.mu.Unlock()
}

func TestDeepCopyConfigSharesNothing(t *testing.T) {
	orig := DefaultConfig()
	orig.Camera.Calibrations = []CalibrationProfile{{ID: "a", Name: "x", Calibration: CameraCalibration{
		Size: [2]float64{640, 480}, H: make([]float64, 9),
		Grid:   &CalibrationGrid{Cols: 30, Rows: 20, Pitch: 10, Dot: 6.15},
		Points: []CalibrationDot{{I: 0, J: 0, X: 1, Y: 2}},
	}}}
	orig.Camera.ActiveCalibration = "a"
	orig.Camera.deriveCalibration()

	cp, err := deepCopyConfig(orig)
	if err != nil {
		t.Fatal(err)
	}
	// a save request that rewrites the profiles in place, then gets rejected
	body := `{"camera":{"calibrations":[{"id":"a","name":"changed","calibration":{"size":[1,1],"H":[9,9,9,9,9,9,9,9,9],` +
		`"grid":{"cols":2,"rows":2,"pitch":1,"originX":0,"originY":0,"dot":1},"points":[{"i":1,"j":1,"x":9,"y":9}]}}]}}`
	if err := json.Unmarshal([]byte(body), &cp); err != nil {
		t.Fatal(err)
	}
	p := orig.Camera.Calibrations[0]
	if p.Name != "x" || p.Calibration.H[0] != 0 || p.Calibration.Grid.Cols != 30 || p.Calibration.Points[0].I != 0 || p.Calibration.Size[0] != 640 {
		t.Fatalf("decoding into the copy changed the original: %+v", p)
	}
	if orig.Camera.Calibration == nil || orig.Camera.Calibration.H[0] != 0 {
		t.Fatal("the derived calibration of the original changed")
	}
}
