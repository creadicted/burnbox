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
