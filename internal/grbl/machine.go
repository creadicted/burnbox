// Package grbl drives a GRBL 1.1 controller over a serial line: it keeps the
// connection alive, polls status and streams programs with the
// character-counting protocol.
package grbl

import (
	"bufio"
	"context"
	"errors"
	"io"
	"log"
	"strconv"
	"strings"
	"sync"
	"time"
)

const rxBufferSize = 127 // GRBL serial RX buffer is 128 bytes, keep one spare

// Realtime commands, sent outside the line buffer.
const (
	cmdStatus    = '?'
	cmdHold      = '!'
	cmdResume    = '~'
	cmdReset     = 0x18
	cmdJogCancel = 0x85
)

// Progress describes the program that runs or ran last.
type Progress struct {
	Kind       string     `json:"kind"` // job, frame, jog, home, unlock, init
	Name       string     `json:"name"`
	Total      int        `json:"total"`
	Sent       int        `json:"sent"`
	Acked      int        `json:"acked"`
	Running    bool       `json:"running"`
	Paused     bool       `json:"paused"`
	Error      string     `json:"error,omitempty"`
	StartedAt  time.Time  `json:"startedAt"`
	FinishedAt *time.Time `json:"finishedAt,omitempty"`
}

// State is a snapshot of the machine, sent to the UI.
type State struct {
	Connected bool              `json:"connected"`
	Port      string            `json:"port"`
	Status    string            `json:"status"` // Idle, Run, Hold:0, Jog, Alarm, Door, Home, Check, Sleep
	MPos      [3]float64        `json:"mpos"`
	WPos      [3]float64        `json:"wpos"`
	Feed      float64           `json:"feed"`
	Spindle   float64           `json:"spindle"`
	Alarm     string            `json:"alarm,omitempty"`
	Message   string            `json:"message,omitempty"`
	Version   string            `json:"version,omitempty"`
	Settings  map[string]string `json:"settings,omitempty"`
	Program   *Progress         `json:"program,omitempty"`
	// Homed is true once $H finished, until the position can no longer be
	// trusted (reconnect, alarm, reset while moving).
	Homed bool `json:"homed"`
	// Firing is true while the laser is switched on by Fire (focusing aid).
	Firing bool `json:"firing"`
	// Watchers is how many browsers are connected to the state stream.
	Watchers int `json:"watchers"`
}

// Opener opens the serial line; it returns the port and its display name.
type Opener func() (io.ReadWriteCloser, string, error)

type Machine struct {
	open Opener

	mu      sync.Mutex
	st      State
	wco     [3]float64
	port    io.ReadWriteCloser
	cancel  context.CancelFunc // cancels the running program
	done    chan struct{}      // closed when the running program ends
	subs    map[chan State]struct{}
	statusN uint64 // counts status reports, to wait for a fresh one
	fireTmr *time.Timer

	wmu    sync.Mutex
	respCh chan string
}

func New(open Opener) *Machine {
	return &Machine{
		open:   open,
		subs:   map[chan State]struct{}{},
		respCh: make(chan string, 512),
		st:     State{Status: "Disconnected", Settings: map[string]string{}},
	}
}

// Snapshot returns a copy of the current state.
func (m *Machine) Snapshot() State {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.snapshotLocked()
}

func (m *Machine) snapshotLocked() State {
	s := m.st
	s.Settings = make(map[string]string, len(m.st.Settings))
	for k, v := range m.st.Settings {
		s.Settings[k] = v
	}
	if m.st.Program != nil {
		p := *m.st.Program
		s.Program = &p
	}
	return s
}

// Subscribe returns a channel that receives the latest state on every change.
func (m *Machine) Subscribe() (<-chan State, func()) {
	ch := make(chan State, 1)
	m.mu.Lock()
	m.subs[ch] = struct{}{}
	m.mu.Unlock()
	return ch, func() {
		m.mu.Lock()
		delete(m.subs, ch)
		m.mu.Unlock()
	}
}

// update mutates the state under the lock and notifies subscribers.
func (m *Machine) update(f func(*State)) {
	m.mu.Lock()
	f(&m.st)
	s := m.snapshotLocked()
	subs := make([]chan State, 0, len(m.subs))
	for ch := range m.subs {
		subs = append(subs, ch)
	}
	m.mu.Unlock()
	for _, ch := range subs {
		select { // keep only the newest state
		case <-ch:
		default:
		}
		select {
		case ch <- s:
		default:
		}
	}
}

// SetWatchers records how many browsers watch the machine.
func (m *Machine) SetWatchers(n int) { m.update(func(s *State) { s.Watchers = n }) }

// Setting returns a GRBL $ setting as a number.
func (m *Machine) Setting(key string) (float64, bool) {
	m.mu.Lock()
	v, ok := m.st.Settings[key]
	m.mu.Unlock()
	if !ok {
		return 0, false
	}
	f, err := strconv.ParseFloat(v, 64)
	return f, err == nil
}

// Run keeps the machine connected until ctx ends.
func (m *Machine) Run(ctx context.Context) {
	for ctx.Err() == nil {
		m.mu.Lock()
		open := m.open
		m.mu.Unlock()
		if open == nil {
			m.update(func(s *State) { s.Connected = false; s.Status = "NotSetUp"; s.Message = "" })
			sleep(ctx, 500*time.Millisecond)
			continue
		}
		port, name, err := open()
		if err != nil {
			m.update(func(s *State) { s.Connected = false; s.Status = "Disconnected"; s.Message = err.Error() })
			sleep(ctx, 2*time.Second)
			continue
		}
		log.Printf("connected to %s", name)
		m.mu.Lock()
		m.port = port
		m.mu.Unlock()
		m.update(func(s *State) {
			s.Connected, s.Port, s.Status, s.Message, s.Alarm, s.Version = true, name, "Unknown", "", "", ""
			s.Homed = false
			s.Settings = map[string]string{}
		})

		connCtx, stop := context.WithCancel(ctx)
		go m.poll(connCtx)
		go func() {
			// Give the controller time to boot (opening the port may reset it),
			// then read its settings for bed size and max power.
			sleep(connCtx, 1500*time.Millisecond)
			if connCtx.Err() == nil {
				if err := m.Start("init", "read settings", []string{"$I", "$$"}); err != nil {
					log.Printf("reading settings: %v", err)
				}
			}
		}()
		err = m.read(port)
		stop()
		log.Printf("connection to %s lost: %v", name, err)
		m.abortProgram("connection lost")
		m.mu.Lock()
		m.port = nil
		m.mu.Unlock()
		port.Close()
		m.update(func(s *State) { s.Connected = false; s.Status = "Disconnected"; s.Message = "connection lost" })
		sleep(ctx, time.Second)
	}
}

func sleep(ctx context.Context, d time.Duration) {
	select {
	case <-ctx.Done():
	case <-time.After(d):
	}
}

func (m *Machine) poll(ctx context.Context) {
	t := time.NewTicker(200 * time.Millisecond)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			m.realtime(cmdStatus)
		}
	}
}

func (m *Machine) write(b []byte) error {
	m.mu.Lock()
	p := m.port
	m.mu.Unlock()
	if p == nil {
		return errors.New("not connected")
	}
	m.wmu.Lock()
	defer m.wmu.Unlock()
	_, err := p.Write(b)
	return err
}

func (m *Machine) realtime(c byte) error { return m.write([]byte{c}) }

func (m *Machine) read(r io.Reader) error {
	sc := bufio.NewScanner(r)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" {
			continue
		}
		switch {
		case strings.HasPrefix(line, "<"):
			m.parseStatus(line)
		case line == "ok" || strings.HasPrefix(line, "error:"):
			select {
			case m.respCh <- line:
			default:
			}
		case strings.HasPrefix(line, "ALARM:"):
			m.update(func(s *State) { s.Alarm = line + " " + alarmText(line) })
		case strings.HasPrefix(line, "Grbl "):
			// Controller (re)started: anything in flight is gone.
			m.drain()
			m.clearFire()
			m.update(func(s *State) {
				if s.Version == "" {
					s.Version = line
				}
			})
		case strings.HasPrefix(line, "$") && strings.Contains(line, "="):
			kv := strings.SplitN(line, "=", 2)
			v := strings.Fields(kv[1])
			if len(v) > 0 {
				m.update(func(s *State) { s.Settings[kv[0]] = v[0] })
			}
		case strings.HasPrefix(line, "[VER:"):
			v := strings.TrimSuffix(strings.TrimPrefix(line, "[VER:"), "]")
			m.update(func(s *State) { s.Version = strings.TrimSuffix(v, ":") })
		case strings.HasPrefix(line, "[MSG:"):
			msg := strings.TrimSuffix(strings.TrimPrefix(line, "[MSG:"), "]")
			m.update(func(s *State) { s.Message = msg })
		}
	}
	if err := sc.Err(); err != nil {
		return err
	}
	return io.EOF
}

func (m *Machine) drain() {
	for {
		select {
		case <-m.respCh:
		default:
			return
		}
	}
}

// parseStatus handles reports like <Idle|MPos:1.000,2.000,0.000|FS:0,0|WCO:0,0,0>.
func (m *Machine) parseStatus(line string) {
	parts := strings.Split(strings.Trim(line, "<>"), "|")
	m.update(func(s *State) {
		s.Status = parts[0]
		if !strings.HasPrefix(parts[0], "Alarm") {
			s.Alarm = ""
		} else {
			s.Homed = false
			// Some firmwares report the code in the status ("Alarm:9") rather than as an ALARM: line.
			if strings.Contains(parts[0], ":") {
				s.Alarm = "ALARM:" + strings.TrimSpace(parts[0][strings.IndexByte(parts[0], ':')+1:])
				if t := alarmText(parts[0]); t != "" {
					s.Alarm += " " + t
				}
			}
		}
		var wpos *[3]float64
		for _, p := range parts[1:] {
			kv := strings.SplitN(p, ":", 2)
			if len(kv) != 2 {
				continue
			}
			nums := parseNums(kv[1])
			switch kv[0] {
			case "MPos":
				copy(s.MPos[:], nums)
			case "WPos":
				var w [3]float64
				copy(w[:], nums)
				wpos = &w
			case "WCO":
				copy(m.wco[:], nums)
			case "FS", "F":
				if len(nums) > 0 {
					s.Feed = nums[0]
				}
				if len(nums) > 1 {
					s.Spindle = nums[1]
				}
			}
		}
		if wpos != nil {
			s.WPos = *wpos
			for i := range 3 {
				s.MPos[i] = wpos[i] + m.wco[i]
			}
		} else {
			for i := range 3 {
				s.WPos[i] = s.MPos[i] - m.wco[i]
			}
		}
		if s.Program != nil && s.Program.Running {
			s.Program.Paused = strings.HasPrefix(s.Status, "Hold") || strings.HasPrefix(s.Status, "Door")
		}
		m.statusN++
	})
}

func parseNums(s string) []float64 {
	var out []float64
	for _, f := range strings.Split(s, ",") {
		v, _ := strconv.ParseFloat(f, 64)
		out = append(out, v)
	}
	return out
}

// SetOpener switches to another serial port (nil: none). The current
// connection is dropped and the new one is opened in the background.
func (m *Machine) SetOpener(open Opener) {
	m.abortProgram("laser reconfigured")
	m.mu.Lock()
	m.open = open
	p := m.port
	m.mu.Unlock()
	if p != nil {
		p.Close()
	}
}

// Busy reports whether a program is running.
func (m *Machine) Busy() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.done != nil
}

// Start streams a program in the background.
func (m *Machine) Start(kind, name string, lines []string) error {
	m.mu.Lock()
	if m.port == nil {
		m.mu.Unlock()
		return errors.New("laser is not connected")
	}
	if m.done != nil {
		m.mu.Unlock()
		return errors.New("laser is busy")
	}
	if strings.HasPrefix(m.st.Status, "Alarm") && kind != "unlock" && kind != "home" && kind != "init" {
		m.mu.Unlock()
		return errors.New("laser is in alarm state: home or unlock first")
	}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	m.cancel, m.done = cancel, done
	m.mu.Unlock()

	m.update(func(s *State) {
		s.Program = &Progress{Kind: kind, Name: name, Total: len(lines), Running: true, StartedAt: time.Now()}
	})
	go func() {
		err := m.stream(ctx, lines)
		now := time.Now()
		m.mu.Lock()
		m.cancel, m.done = nil, nil
		m.mu.Unlock()
		m.update(func(s *State) {
			if s.Program == nil {
				return
			}
			s.Program.Running, s.Program.Paused = false, false
			s.Program.FinishedAt = &now
			if s.Program.Kind == "home" && err == nil {
				s.Homed = true
			}
			if err != nil && s.Program.Error == "" {
				s.Program.Error = err.Error()
			}
		})
		close(done)
	}()
	return nil
}

func (m *Machine) stream(ctx context.Context, lines []string) error {
	m.drain()
	var inflight []int
	used, sent, acked := 0, 0, 0
	for acked < len(lines) {
		for sent < len(lines) && (len(inflight) == 0 || used+len(lines[sent])+1 <= rxBufferSize) {
			l := lines[sent]
			if err := m.write([]byte(l + "\n")); err != nil {
				return err
			}
			inflight = append(inflight, len(l)+1)
			used += len(l) + 1
			sent++
			n := sent
			m.update(func(s *State) { s.Program.Sent = n })
		}
		select {
		case <-ctx.Done():
			return context.Cause(ctx)
		case r := <-m.respCh:
			used -= inflight[0]
			inflight = inflight[1:]
			acked++
			n := acked
			m.update(func(s *State) { s.Program.Acked = n })
			if r != "ok" {
				bad := lines[acked-1]
				m.haltMotion()
				return errors.New(r + " " + errorText(r) + " (line " + strconv.Itoa(acked) + ": " + bad + ")")
			}
		}
	}
	// Everything is acknowledged but the planner may still be moving: wait
	// for a fresh status report that says Idle.
	m.mu.Lock()
	seen := m.statusN
	m.mu.Unlock()
	for {
		m.mu.Lock()
		idle := m.statusN > seen+1 && (m.st.Status == "Idle" || strings.HasPrefix(m.st.Status, "Alarm"))
		alarm := m.st.Alarm
		m.mu.Unlock()
		if idle {
			if alarm != "" {
				return errors.New(alarm)
			}
			return nil
		}
		select {
		case <-ctx.Done():
			return context.Cause(ctx)
		case <-time.After(100 * time.Millisecond):
		}
	}
}

// haltMotion stops the machine quickly but keeps its position: feed hold,
// let it decelerate, then soft reset (which also switches the laser off).
func (m *Machine) haltMotion() {
	m.clearFire()
	m.realtime(cmdHold)
	time.Sleep(400 * time.Millisecond)
	m.realtime(cmdReset)
	m.drain()
}

func (m *Machine) abortProgram(reason string) {
	m.mu.Lock()
	cancel, done := m.cancel, m.done
	m.mu.Unlock()
	if cancel == nil {
		return
	}
	m.update(func(s *State) {
		if s.Program != nil && s.Program.Error == "" {
			s.Program.Error = reason
		}
	})
	cancel()
	<-done
}

// Pause holds the running program; the laser switches off while held.
func (m *Machine) Pause() error { return m.realtime(cmdHold) }

// Resume continues after Pause.
func (m *Machine) Resume() error { return m.realtime(cmdResume) }

// Stop aborts whatever runs and leaves the laser off.
func (m *Machine) Stop() error {
	m.mu.Lock()
	connected := m.port != nil
	m.mu.Unlock()
	if !connected {
		return errors.New("laser is not connected")
	}
	m.mu.Lock()
	moving := m.st.Status == "Run" || m.st.Status == "Jog" || m.st.Status == "Home"
	m.mu.Unlock()
	if moving {
		// A reset while moving loses steps; GRBL raises ALARM:3 too, but be safe.
		m.update(func(s *State) { s.Homed = false })
	}
	go m.abortProgram("stopped")
	m.haltMotion()
	return nil
}

// fireTimeout is how long the laser stays on after the last Fire call. The
// UI keeps calling while the button is held, so a closed tab, a lost network
// or a crashed browser cannot leave the laser burning.
const fireTimeout = 3 * time.Second

// Fire switches the laser on without moving it, at power (0..1 of the
// controller's maximum S). Call it again to keep it on; it switches itself off
// fireTimeout after the last call.
func (m *Machine) Fire(power float64) error {
	m.mu.Lock()
	switch {
	case m.port == nil:
		m.mu.Unlock()
		return errors.New("laser is not connected")
	case m.done != nil:
		m.mu.Unlock()
		return errors.New("laser is busy")
	case strings.HasPrefix(m.st.Status, "Alarm"):
		m.mu.Unlock()
		return errors.New("laser is in alarm state: home or unlock first")
	}
	m.mu.Unlock()
	max, ok := m.Setting("$30")
	if !ok || max <= 0 {
		max = 1000
	}
	if err := m.write([]byte("M3 S" + strconv.FormatFloat(power*max, 'f', 0, 64) + "\n")); err != nil {
		return err
	}
	m.mu.Lock()
	if m.fireTmr != nil {
		m.fireTmr.Stop()
	}
	m.fireTmr = time.AfterFunc(fireTimeout, func() { m.FireOff() })
	m.mu.Unlock()
	m.update(func(s *State) { s.Firing = true })
	return nil
}

// FireOff switches the laser off again after Fire.
func (m *Machine) FireOff() error {
	m.mu.Lock()
	was := m.st.Firing
	m.mu.Unlock()
	if !was {
		return nil
	}
	m.clearFire()
	return m.write([]byte("M5\n"))
}

func (m *Machine) clearFire() {
	m.mu.Lock()
	if m.fireTmr != nil {
		m.fireTmr.Stop()
		m.fireTmr = nil
	}
	m.mu.Unlock()
	m.update(func(s *State) { s.Firing = false })
}

// JogCancel stops a jog in progress.
func (m *Machine) JogCancel() error { return m.realtime(cmdJogCancel) }

// alarmTexts are the GRBL 1.1 alarm codes (also used by the Ortur 1.1f firmware).
// Other firmwares number them differently, so only known codes get a text.
var alarmTexts = map[string]string{
	"1": "hard limit triggered",
	"2": "move outside the work area",
	"3": "reset while moving, position lost",
	"4": "probe fail: not in the expected start state",
	"5": "probe fail: no contact",
	"6": "homing failed: reset during the cycle",
	"7": "homing failed: door opened",
	"8": "homing failed: could not clear the limit switch when pulling off",
	"9": "homing failed: could not find the limit switch within the search distance",
}

// alarmText describes an "ALARM:n" or "Alarm:n" code in brackets, or "" when unknown.
func alarmText(code string) string {
	if i := strings.IndexByte(code, ':'); i >= 0 {
		code = code[i+1:]
	}
	if t, ok := alarmTexts[strings.TrimSpace(code)]; ok {
		return "(" + t + ")"
	}
	return ""
}

// errorTexts are the common GRBL 1.1 "error:n" codes.
var errorTexts = map[string]string{
	"1":  "G-code letter without a number",
	"2":  "bad number",
	"3":  "unsupported $ command",
	"4":  "negative value",
	"5":  "homing is not enabled ($22)",
	"8":  "$ command only works when idle",
	"9":  "locked: home or unlock first",
	"10": "soft limits need homing enabled",
	"14": "line too long",
	"15": "jog outside the work area",
	"17": "laser mode needs PWM output",
	"20": "unsupported command",
	"21": "conflicting G-code commands",
	"22": "feed rate not set",
	"33": "invalid target",
}

// errorText describes an "error:n" code in brackets, or "" when unknown.
func errorText(code string) string {
	if t, ok := errorTexts[strings.TrimPrefix(code, "error:")]; ok {
		return "(" + t + ")"
	}
	return ""
}
