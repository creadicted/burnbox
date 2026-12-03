package server

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"log"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// CameraConfig selects where the live picture comes from.
type CameraConfig struct {
	Device string `json:"device,omitempty"` // V4L2 device such as /dev/video0, streamed through ffmpeg
	URL    string `json:"url,omitempty"`    // or any stream/page URL the browser can show directly
	Width  int    `json:"width,omitempty"`
	Height int    `json:"height,omitempty"`
	FPS    int    `json:"fps,omitempty"`
	// Calibration maps the raw camera frame onto the bed; the UI fits and applies it.
	Calibration *CameraCalibration `json:"calibration,omitempty"`
}

// CameraCalibration is stored as the UI computed it (see ui/src/lib/calibration.ts).
type CameraCalibration struct {
	Size [2]float64 `json:"size"` // camera frame the points were picked on, px
	H    []float64  `json:"H"`    // 3x3 homography, row-major
	K1   float64    `json:"k1"`
	K2   float64    `json:"k2"`
	RMS  float64    `json:"rms"` // fit error, mm
}

func (c *CameraCalibration) validate() error {
	if c == nil {
		return nil
	}
	if len(c.H) != 9 || c.Size[0] <= 0 || c.Size[1] <= 0 {
		return errors.New("camera calibration is incomplete")
	}
	for _, v := range append([]float64{c.K1, c.K2, c.RMS}, c.H...) {
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return errors.New("camera calibration has invalid numbers")
		}
	}
	return nil
}

type CameraDevice struct {
	Path string `json:"path"`
	Name string `json:"name"`
	USB  bool   `json:"usb"`
	// Internal marks the SoC's own codec/ISP nodes (Raspberry Pi), which are not cameras.
	Internal bool `json:"internal"`
}

var internalPrefixes = []string{"bcm2835-", "rpi-hevc-dec", "pispbe", "rp1-"}

func isInternalVideo(name string) bool {
	for _, p := range internalPrefixes {
		if strings.HasPrefix(name, p) {
			return true
		}
	}
	return false
}

func rank(d CameraDevice) int {
	switch {
	case d.Internal:
		return 2
	case d.USB:
		return 0
	}
	return 1
}

// CameraDevices lists V4L2 capture devices, USB cameras first, internal nodes last.
func CameraDevices() []CameraDevice {
	paths, _ := filepath.Glob("/dev/video*")
	var out []CameraDevice
	for _, p := range paths {
		base := filepath.Base(p)
		sys := "/sys/class/video4linux/" + base
		name, _ := os.ReadFile(sys + "/name")
		dev, _ := filepath.EvalSymlinks(sys + "/device")
		// Skip the second node most UVC cameras expose for metadata only.
		if idx, err := os.ReadFile(sys + "/index"); err == nil && strings.TrimSpace(string(idx)) != "0" {
			continue
		}
		n := strings.TrimSpace(string(name))
		out = append(out, CameraDevice{Path: p, Name: n, USB: strings.Contains(dev, "usb"), Internal: isInternalVideo(n)})
	}
	sort.SliceStable(out, func(i, j int) bool { return rank(out[i]) < rank(out[j]) })
	return out
}

// camera runs one ffmpeg process per device and fans its JPEG frames out to
// every viewer. ffmpeg stops a few seconds after the last viewer leaves.
type camera struct {
	mu      sync.Mutex
	cfg     CameraConfig
	viewers map[chan []byte]struct{}
	stop    context.CancelFunc
	last    []byte
	err     error
}

func newCamera(cfg CameraConfig) *camera {
	return &camera{cfg: cfg, viewers: map[chan []byte]struct{}{}}
}

func (c *camera) configure(cfg CameraConfig) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.cfg = cfg
	if c.stop != nil {
		c.stop() // viewers reconnect and start the new device
		c.stop = nil
	}
}

func (c *camera) subscribe() (chan []byte, func(), error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.cfg.Device == "" {
		return nil, nil, errors.New("no camera device configured")
	}
	ch := make(chan []byte, 2)
	c.viewers[ch] = struct{}{}
	if c.stop == nil {
		ctx, cancel := context.WithCancel(context.Background())
		c.stop = cancel
		go c.run(ctx, c.cfg)
	}
	return ch, func() {
		c.mu.Lock()
		delete(c.viewers, ch)
		c.mu.Unlock()
		time.AfterFunc(5*time.Second, func() {
			c.mu.Lock()
			defer c.mu.Unlock()
			if len(c.viewers) == 0 && c.stop != nil {
				c.stop()
				c.stop = nil
			}
		})
	}, nil
}

func (c *camera) run(ctx context.Context, cfg CameraConfig) {
	ff, err := exec.LookPath("ffmpeg")
	if err != nil {
		c.fail(errors.New("ffmpeg is not installed (sudo apt install ffmpeg)"))
		return
	}
	args := []string{"-hide_banner", "-loglevel", "error", "-f", "v4l2", "-input_format", "mjpeg"}
	if cfg.Width > 0 && cfg.Height > 0 {
		args = append(args, "-video_size", fmt.Sprintf("%dx%d", cfg.Width, cfg.Height))
	}
	if cfg.FPS > 0 {
		args = append(args, "-framerate", fmt.Sprint(cfg.FPS))
	}
	// Copy MJPEG straight through when the camera delivers it; otherwise
	// re-encode. Either way frames arrive as concatenated JPEGs.
	args = append(args, "-i", cfg.Device, "-c:v", "mjpeg", "-q:v", "5", "-f", "image2pipe", "-")
	cmd := exec.CommandContext(ctx, ff, args...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.StdoutPipe()
	if err != nil {
		c.fail(err)
		return
	}
	if err := cmd.Start(); err != nil {
		c.fail(err)
		return
	}
	r := bufio.NewReaderSize(out, 1<<20)
	var frame []byte
	for {
		b, err := r.ReadByte()
		if err != nil {
			break
		}
		frame = append(frame, b)
		n := len(frame)
		if n >= 2 && frame[n-2] == 0xFF && b == 0xD9 { // end of image
			if len(frame) > 2 && frame[0] == 0xFF && frame[1] == 0xD8 {
				c.publish(frame)
			}
			frame = nil
		}
	}
	cmd.Wait()
	if ctx.Err() == nil {
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = "camera stream ended"
		}
		log.Printf("camera: %s", msg)
		c.fail(errors.New(msg))
	}
}

func (c *camera) publish(f []byte) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.last, c.err = f, nil
	for ch := range c.viewers {
		select {
		case ch <- f:
		default: // slow viewer: drop the frame
		}
	}
}

func (c *camera) fail(err error) {
	c.mu.Lock()
	c.err = err
	c.stop = nil
	viewers := c.viewers
	c.viewers = map[chan []byte]struct{}{}
	c.mu.Unlock()
	for ch := range viewers {
		close(ch)
	}
}

const boundary = "burnboxframe"

func (s *Server) cameraStream(w http.ResponseWriter, r *http.Request) {
	ch, unsub, err := s.cam.subscribe()
	if err != nil {
		fail(w, 404, err)
		return
	}
	defer unsub()
	w.Header().Set("Content-Type", "multipart/x-mixed-replace; boundary="+boundary)
	w.Header().Set("Cache-Control", "no-cache")
	fl, _ := w.(http.Flusher)
	for {
		select {
		case <-r.Context().Done():
			return
		case f, ok := <-ch:
			if !ok {
				return
			}
			fmt.Fprintf(w, "--%s\r\nContent-Type: image/jpeg\r\nContent-Length: %d\r\n\r\n", boundary, len(f))
			w.Write(f)
			io := "\r\n"
			w.Write([]byte(io))
			if fl != nil {
				fl.Flush()
			}
		}
	}
}

func (s *Server) cameraSnapshot(w http.ResponseWriter, r *http.Request) {
	ch, unsub, err := s.cam.subscribe()
	if err != nil {
		fail(w, 404, err)
		return
	}
	defer unsub()
	select {
	case f, ok := <-ch:
		if !ok {
			s.cam.mu.Lock()
			err := s.cam.err
			s.cam.mu.Unlock()
			if err == nil {
				err = errors.New("camera stopped")
			}
			fail(w, 502, err)
			return
		}
		w.Header().Set("Content-Type", "image/jpeg")
		w.Header().Set("Cache-Control", "no-cache")
		w.Write(f)
	case <-time.After(8 * time.Second):
		fail(w, 504, errors.New("camera sent no picture"))
	}
}
