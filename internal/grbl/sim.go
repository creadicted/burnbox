package grbl

import (
	"fmt"
	"io"
	"math"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Sim is a tiny fake GRBL controller for development without a laser.
// It moves at Speedup times the requested feed.
type Sim struct {
	Speedup float64

	mu      sync.Mutex
	cond    *sync.Cond
	queue   []string
	hold    bool
	alarm   bool
	x, y    float64
	feed, s float64
	state   string
	closed  bool
	gen     int // bumped on reset to cancel the current move
	out     *io.PipeWriter
	in      *io.PipeReader
	partial []byte
	set     map[string]string // $ settings
}

func NewSim() *Sim {
	pr, pw := io.Pipe()
	s := &Sim{Speedup: 10, out: pw, in: pr, state: "Idle", feed: 1000,
		set: map[string]string{"$30": "1000", "$32": "1", "$22": "1", "$130": "300.000", "$131": "190.000"}}
	s.cond = sync.NewCond(&s.mu)
	go s.run()
	go s.send("\r\nGrbl 1.1f ['$' for help]\r\n")
	return s
}

func (s *Sim) Read(p []byte) (int, error) { return s.in.Read(p) }

func (s *Sim) Close() error {
	s.mu.Lock()
	s.closed = true
	s.cond.Broadcast()
	s.mu.Unlock()
	return s.out.Close()
}

func (s *Sim) send(text string) { s.out.Write([]byte(text)) }

func (s *Sim) Write(p []byte) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, b := range p {
		switch b {
		case '?':
			st := s.state
			if s.hold {
				st = "Hold:0"
			}
			if s.alarm {
				st = "Alarm"
			}
			go s.send(fmt.Sprintf("<%s|MPos:%.3f,%.3f,0.000|FS:%.0f,%.0f>\r\n", st, s.x, s.y, s.feed, s.s))
		case '!':
			s.hold = true
		case '~':
			s.hold = false
			s.cond.Broadcast()
		case 0x18:
			s.queue, s.hold, s.partial, s.s = nil, false, nil, 0
			s.gen++
			s.state = "Idle"
			s.cond.Broadcast()
			go s.send("\r\nGrbl 1.1f ['$' for help]\r\n")
		case 0x85:
			if s.state == "Jog" {
				s.gen++
			}
		case '\n':
			s.queue = append(s.queue, strings.TrimSpace(string(s.partial)))
			s.partial = nil
			s.cond.Broadcast()
		default:
			s.partial = append(s.partial, b)
		}
	}
	return len(p), nil
}

var simWord = regexp.MustCompile(`([A-Z])([-+]?[0-9.]+)`)

func (s *Sim) run() {
	s.mu.Lock()
	defer s.mu.Unlock()
	for {
		for len(s.queue) == 0 && !s.closed {
			s.cond.Wait()
		}
		if s.closed {
			return
		}
		l := s.queue[0]
		s.queue = s.queue[1:]
		reply := s.exec(l)
		if len(s.queue) == 0 && (s.state == "Run" || s.state == "Jog") {
			s.state = "Idle"
		}
		go s.send(reply + "\r\n")
	}
}

// exec runs one line with s.mu held; it releases the lock while moving.
func (s *Sim) exec(l string) string {
	switch {
	case l == "$I":
		go s.send("[VER:1.1f.SIM:]\r\n[OPT:VML,35,254]\r\n")
		return "ok"
	case l == "$$":
		out := ""
		for _, k := range []string{"$30", "$32", "$22", "$130", "$131"} {
			out += k + "=" + s.set[k] + "\r\n"
		}
		go s.send(out)
		return "ok"
	case l == "$X":
		s.alarm = false
		go s.send("[MSG:Caution: Unlocked]\r\n")
		return "ok"
	case l == "$H":
		s.alarm = false
		s.state = "Home"
		s.moveTo(0, 0, 3000)
		s.state = "Idle"
		return "ok"
	case strings.HasPrefix(l, "$J="):
		if s.alarm {
			return "error:9"
		}
		s.state = "Jog"
		x, y := s.x, s.y
		rel := strings.Contains(l, "G91")
		f := 1000.0
		for _, m := range simWord.FindAllStringSubmatch(l[3:], -1) {
			v, _ := strconv.ParseFloat(m[2], 64)
			switch m[1] {
			case "X":
				if rel {
					x += v
				} else {
					x = v
				}
			case "Y":
				if rel {
					y += v
				} else {
					y = v
				}
			case "F":
				f = v
			}
		}
		s.moveTo(x, y, f)
		s.state = "Idle"
		return "ok"
	case strings.HasPrefix(l, "$") && strings.Contains(l, "="):
		kv := strings.SplitN(l, "=", 2)
		s.set[kv[0]] = kv[1]
		return "ok"
	case strings.HasPrefix(l, "$"):
		return "ok"
	}
	if s.alarm {
		return "error:9"
	}
	if strings.Contains(l, "M5") {
		s.s = 0
	}
	x, y, move, rapid := s.x, s.y, false, false
	for _, m := range simWord.FindAllStringSubmatch(l, -1) {
		v, _ := strconv.ParseFloat(m[2], 64)
		switch m[1] {
		case "G":
			if v == 0 {
				rapid = true
			}
		case "X":
			x, move = v, true
		case "Y":
			y, move = v, true
		case "F":
			s.feed = v
		case "S":
			s.s = v
		}
	}
	if move {
		if x < 0 || y < 0 || x > 300 || y > 190 {
			s.alarm = true
			go s.send("ALARM:2\r\n")
			return "error:2"
		}
		s.state = "Run"
		f := s.feed
		if rapid {
			f = 6000
		}
		s.moveTo(x, y, f)
		if len(s.queue) == 0 {
			s.state = "Idle"
		}
	}
	return "ok"
}

func (s *Sim) moveTo(x, y, feed float64) {
	gen := s.gen
	x0, y0 := s.x, s.y
	d := math.Hypot(x-x0, y-y0)
	total := time.Duration(d / feed * 60 / s.Speedup * float64(time.Second))
	start := time.Now()
	var held time.Duration
	for {
		for s.hold && s.gen == gen && !s.closed {
			h := time.Now()
			s.cond.Wait()
			held += time.Since(h)
		}
		if s.gen != gen || s.closed {
			return
		}
		el := time.Since(start) - held
		if el >= total {
			s.x, s.y = x, y
			return
		}
		t := float64(el) / float64(total)
		s.x, s.y = x0+(x-x0)*t, y0+(y-y0)*t
		s.mu.Unlock()
		time.Sleep(20 * time.Millisecond)
		s.mu.Lock()
	}
}
