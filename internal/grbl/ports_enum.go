//go:build !darwin || cgo

package grbl

import "go.bug.st/serial/enumerator"

func detailedPorts() ([]portDetails, error) {
	list, err := enumerator.GetDetailedPortsList()
	if err != nil {
		return nil, err
	}
	out := make([]portDetails, len(list))
	for i, p := range list {
		out[i] = portDetails{Name: p.Name, IsUSB: p.IsUSB, VID: p.VID, PID: p.PID, Product: p.Product, SerialNumber: p.SerialNumber}
	}
	return out, nil
}
