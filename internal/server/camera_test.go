package server

import "testing"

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
