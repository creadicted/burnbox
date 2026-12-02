# Burnbox

A small, opinionated control app for the **Ortur R2 (10 W or 20 W)**. It runs on a Raspberry Pi
(or any Linux box) plugged into the laser over USB, and gives you a web UI you can use
from anywhere on your network, so the laser can live in the garage.

One material, one set of settings: **Cut**, **Engrave lines** and **Engrave image**.
No layer tables, no 200 options.

## What it does

- **Move panel** with a jog pad (step or hold-to-move), speed, go to X/Y, saved positions and a hold-to-fire button (max 10 % power) for focusing. Alt + arrow keys jog the laser.
- **Device settings** (laser, model, auto-home on connect, basic settings such as job checklist, return to finish position, continuous framing, M7/M8 air assist and fast whitespace scan, camera, work area and origin corner) and **Settings** (units, grid, snapping, arrow-key move increments, camera view), each with a menu on the left.
- **Setup wizard**: finds the laser's USB serial port, connects, and shows what the
  controller reports (firmware, work area `$130/$131`, max power `$30`, laser mode `$32`,
  homing `$22`). Then pick a camera.

**Orientation:** the bed is always shown with the front at the bottom. The Ortur R2 homes to the **front-left** corner (X0 Y0, Y growing toward the back), which is the default. If your machine's origin is another corner, set it under Device settings, Work area; Burnbox then converts all coordinates it sends. Material settings live in the app sidebar.
- **Open a file**: SVG (red lines cut, other colors engrave, changeable per color),
  PNG/JPG (dithered and raster-engraved), or G-code (sent as-is with its own settings).
- **Place it**: drag the job on the bed preview. Anything that would leave the bed
  (overscan included) is refused before the laser moves.
- **Frame, Start, Pause/Resume, Stop**: frame traces the outline with a faint dot.
  Stop is a feed hold followed by a soft reset, so the laser is off and position is kept.
- **Live status**: position, state, progress and time left, streamed to every open browser.
- **Camera**: streams a USB camera (via ffmpeg) or shows any network camera URL.

Jobs run engrave first, then cuts, with inner contours cut before outer ones so parts
don't drop before they're finished.

## Run it on a notebook

The simplest start: plug the R2 into your notebook with USB and run the binary for your
system (`burnbox-darwin-arm64` for Apple Silicon Macs, `burnbox-windows-amd64.exe`,
`burnbox-linux-amd64`). Open `http://localhost:8080`, or `http://<notebook-ip>:8080` from
your phone. On macOS, allow it once in System Settings → Privacy & Security, or run
`xattr -d com.apple.quarantine burnbox-darwin-arm64`. Windows may need the CH340 USB driver.

USB camera streaming uses Linux video devices, so on macOS/Windows use a network camera
URL for now.

## Run it on a Raspberry Pi

```sh
make deploy                  # first time: build, install, enable the service
make redeploy                # later: build and swap just the binary
```

Needs Go 1.24+ and Node 20+ on your computer, and ssh access to the Pi. The target
defaults to the ssh host alias `burnbox`; use `make deploy PI=pi@raspberrypi.local` for
another host. You'll be asked for the Pi's sudo password once.

`make deploy` copies the binary to `/opt/burnbox`, installs `ffmpeg` (for a USB camera),
installs and enables the systemd unit from `deploy/burnbox.service`, and starts it. It
only writes `burnbox.json` if there isn't one yet, so redeploys keep your settings.
Both commands end by printing the URL; `make url` prints it again.

Open that URL (e.g. `http://raspberrypi.local:8080`) and follow the setup.

The config lives in `burnbox.json` next to the binary and is written by the setup wizard.

## Develop

```sh
make dev     # Go backend with the simulated laser + Vite on http://localhost:5173
make test
```

`go run . -sim` starts a fake GRBL controller, so the whole UI works without a laser.

## Safety

This drives a 20 W laser. Never leave a job unattended without a way to cut power:
keep the camera on it, use the R2's flame detection and lid interlock, and put the laser
on a smart plug you can switch off remotely. The default material settings are starting
values: run a small test on your plywood first.

## Layout

```
main.go                  flags, config, wiring
internal/grbl            serial connection, GRBL status, character-counting streamer, simulator
internal/gcode           G-code analysis/translation, design → G-code (vectors + raster)
internal/server          HTTP API, server-sent events, camera, setup; embeds the built UI
ui/                      React + TypeScript (Vite)
deploy/burnbox.service   systemd unit
```
