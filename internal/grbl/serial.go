package grbl

import (
	"errors"
	"io"
	"sort"
	"strings"

	"go.bug.st/serial"
)

// SimPort is the port name that selects the built-in simulator.
const SimPort = "sim"

// PortInfo describes a serial port for the setup screen.
type PortInfo struct {
	Name    string `json:"name"`
	USB     bool   `json:"usb"`
	VID     string `json:"vid,omitempty"`
	PID     string `json:"pid,omitempty"`
	Product string `json:"product,omitempty"`
	Serial  string `json:"serial,omitempty"`
	Likely  bool   `json:"likely"` // looks like a laser controller
}

// Ports lists serial ports, USB ones first.
func Ports() ([]PortInfo, error) {
	list, err := detailedPorts()
	if err != nil {
		return nil, err
	}
	var out []PortInfo
	for _, p := range list {
		if !p.IsUSB && !strings.Contains(p.Name, "ttyUSB") && !strings.Contains(p.Name, "ttyACM") {
			continue // skip built-in UARTs like /dev/ttyS0
		}
		info := PortInfo{Name: p.Name, USB: p.IsUSB, VID: p.VID, PID: p.PID, Product: p.Product, Serial: p.SerialNumber}
		info.Likely = knownUSBSerial(p.VID)
		out = append(out, info)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].Likely && !out[j].Likely })
	return out, nil
}

// knownUSBSerial reports chips that GRBL boards (Ortur included) commonly use.
func knownUSBSerial(vid string) bool {
	switch strings.ToUpper(vid) {
	case "1A86", // WCH CH340/CH343
		"10C4", // Silicon Labs CP210x
		"0403", // FTDI
		"303A", // Espressif native USB
		"2341", // Arduino
		"0483": // STMicro virtual COM port
		return true
	}
	return false
}

// SerialOpener opens the given port. "auto" picks the first likely USB port
// and "sim" starts the simulator.
func SerialOpener(port string, baud int) Opener {
	if port == SimPort {
		return func() (io.ReadWriteCloser, string, error) { return NewSim(), "simulator", nil }
	}
	return func() (io.ReadWriteCloser, string, error) {
		name := port
		if name == "auto" {
			ports, err := Ports()
			if err != nil {
				return nil, "", err
			}
			if len(ports) == 0 {
				return nil, "", errors.New("no USB serial port found: is the laser plugged in and switched on?")
			}
			name = ports[0].Name
		}
		if baud <= 0 {
			baud = 115200
		}
		p, err := serial.Open(name, &serial.Mode{BaudRate: baud})
		if err != nil {
			return nil, "", err
		}
		return p, name, nil
	}
}

type portDetails struct {
	Name, VID, PID, Product, SerialNumber string
	IsUSB                                 bool
}
