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
