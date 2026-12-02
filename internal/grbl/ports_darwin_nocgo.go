//go:build darwin && !cgo

package grbl

import (
	"strings"

	"go.bug.st/serial"
)

// Without cgo macOS can't query USB details, so infer them from the device
// name. Only the call-out devices (/dev/cu.*) are useful for talking to GRBL.
func detailedPorts() ([]portDetails, error) {
	names, err := serial.GetPortsList()
	if err != nil {
		return nil, err
	}
	var out []portDetails
	for _, n := range names {
		if !strings.HasPrefix(n, "/dev/cu.") {
			continue
		}
		d := portDetails{Name: n}
		d.IsUSB = strings.Contains(n, "usbserial") || strings.Contains(n, "usbmodem") || strings.Contains(n, "wchusbserial") || strings.Contains(n, "SLAB")
		if strings.Contains(n, "wchusbserial") {
			d.VID = "1A86" // WCH CH340, as on many GRBL boards
		}
		out = append(out, d)
	}
	return out, nil
}
