# Burnbox

![Burnbox: a job placed on the bed, with the Place, Frame and Burn steps](docs/assets/readme-header.png)

A small, opinionated control app for the **Ortur R2 (10 W or 20 W)**. It runs on a Raspberry Pi
(or any Linux box) plugged into the laser over USB, and gives you a web UI you can use
from anywhere on your network, so the laser can live in the garage.

One material, one set of settings: **Cut**, **Engrave lines** and **Engrave image**.
No layer tables, no 200 options.

## What it does

The UI follows one flow, **Place, Frame, Burn**, in a night scheme (default) or a light "Workshop" scheme (sun/moon button).

- **Bed** with rulers, the chosen material as the bed colour (or a plain plate), grid and snapping, a camera underlay, and the laser head. Tools (single keys): Select `V`, Pan `H` (or Space + drag, wheel zooms), Measure `M`, Inspect an object `I`, Frame an area `Z`, Move laser `J` (click the bed to send the head there), Camera `C`, Material preview `W`, Grid and snap `G`, Open file `O`, Undo `Ctrl+Z` (job moves and resizes).
- **Draw on the bed**: rectangles, ellipses and lines (cut or engrave), move, delete, undo; saved as SVG.
- **Drawings**: keep SVG files on the Pi, open them later from any browser, export them again.
- **Open a file**: SVG (red lines cut, other colors engrave, changeable per color), PNG/JPG (dithered and raster-engraved), or G-code (sent as-is with its own settings).
- **Place it**: drag the job, nudge it with the arrow keys, scale it from a corner or the W field, type X/Y, centre it or move it to the laser. Anything that would leave the bed (overscan included) is refused before the laser moves.
- **What happens**: one row per operation (Cut, Engrave lines, Engrave image) with power, speed and passes. Edits apply to this job only, with a live estimate.
- **Materials**: pick a preset (ten typical starting values for a 20 W diode are included), create your own, or manage them in the Materials sheet (pencil next to the material chip).
- **Laser tab**: head position (type X/Y and press Enter), jog pad, step and speed, continuous jog, saved positions, and hold-to-fire (max 10 % power) for focusing. Alt + arrow keys jog from anywhere.
- **Steps**: Place, Frame, Burn (top bar, or Next/Back in the run bar). The job is frozen once you leave Place.
- **Run bar**: Frame step: trace the outline. Burn step: three pre-flight checks and hold-to-start (0.8 s). While burning: percent, time left, a two-part bar (engrave, cut), the current step, Pause/Resume and Stop. Afterwards: "Did it cut through?" with a one-click extra pass, Next file, Burn again. The red Stop button appears whenever the head moves and `Esc` triggers it.
- **Machine sheet** (machine chip): serial ports and simulator, the controller's settings with one-click fixes for laser mode (`$32`) and homing (`$22`), frame power and camera (USB, network URL, none), with a camera calibration against the printed mat (named profiles, automatic dot finding, laser-assisted orientation check). First launch opens it automatically.
- **Settings guide** (book button): what every setting does, starting values per material, a test grid that burns as a normal job and saves the winning square into your material, and a fix-it table.
- **Device settings** and **Preferences** (from the Machine sheet): laser model, auto-home, job checklist, return position, continuous framing, M7/M8, fast whitespace, origin corner, units, grid, snapping, nudge steps, camera view.
- **Live status**: position, state, progress and time left, streamed to every open browser; the status bar shows firmware, port, bed, live `S`, air and how many browsers are watching.

**Orientation:** the bed is always shown with the front at the bottom. The Ortur R2 homes to the **front-left** corner (X0 Y0, Y growing toward the back), which is the default. If your machine's origin is another corner, set it under Device settings, Work area; Burnbox then converts all coordinates it sends.

Jobs run engrave first, then cuts, with inner contours cut before outer ones so parts
don't drop before they're finished. Frame traces the outline with a faint dot; Stop is a
feed hold followed by a soft reset, so the laser is off and position is kept.

## Install

Download the latest build from the [Releases page](https://github.com/creadicted/burnbox/releases); full instructions are in the [docs](https://creadicted.github.io/burnbox/install).

- **Raspberry Pi / Debian / Ubuntu (64-bit):** `curl -fsSL https://raw.githubusercontent.com/creadicted/burnbox/main/install.sh | sudo sh` installs the `.deb`, a systemd service (`burnbox`, config in `/var/lib/burnbox/burnbox.json`) and prints the URL.
- **Windows:** run `burnbox-<version>-windows-amd64-setup.exe` (unsigned: SmartScreen → More info → Run anyway).
- **macOS / other Linux:** unpack the archive and run `./burnbox`, then open `http://localhost:8080`. On macOS allow it once in System Settings → Privacy & Security, or `xattr -d com.apple.quarantine burnbox`.

USB camera streaming uses Linux video devices, so on macOS/Windows use a network camera URL for now. Windows may need the CH340 USB driver.

## Deploy a development build to a Pi

```sh
make deploy                  # first time: build, install to /opt/burnbox, enable the service
make redeploy                # later: build and swap just the binary
```

Needs Go 1.24+ and Node 20+ on your computer, and ssh access to the Pi (user `pi`). The target
defaults to the ssh host alias `burnbox`; use `make deploy PI=pi@raspberrypi.local` for
another host. You'll be asked for the Pi's sudo password once. This is separate from the
`.deb` install above (different paths); don't use both on one Pi.

`make deploy` copies the binary to `/opt/burnbox`, installs `ffmpeg` (for a USB camera),
installs and enables the systemd unit from `deploy/burnbox.service`, and starts it. It
only writes `burnbox.json` if there isn't one yet, so redeploys keep your settings.
Both commands end by printing the URL; `make url` prints it again.

## Release

1. Bump `VERSION` and add the `CHANGELOG.md` entry (every PR does this).
2. Merge the PR. When a push to `main` changes `VERSION` and the tag `vX.Y.Z` does not exist yet, `.github/workflows/auto-release.yml` (using `packaging/release-check.sh`) creates that tag. It fails, instead of releasing, if `VERSION` is not `X.Y.Z` or `CHANGELOG.md` has no `## [X.Y.Z]` entry. A push that leaves `VERSION` alone releases nothing.
3. `.github/workflows/release.yml` (called by the auto-release, or started by pushing a `v*` tag by hand) checks the tag against `VERSION`, runs the Go tests, builds archives (linux, macOS, Windows), `.deb` packages (arm64, amd64) and the Windows installer, writes `SHA256SUMS` and creates the GitHub Release with the changelog entry as notes.

To release a version whose tag is missing (for example a failed run), start **Auto release** by hand under Actions, or push the tag yourself: `git tag v$(cat VERSION) && git push origin v$(cat VERSION)`. `packaging/release-check.test.sh` tests the decision logic.

`make dist` builds everything except the Windows installer into `dist/` locally (packaging config in `packaging/`).

## Develop

```sh
make dev     # Go backend with the simulated laser + Vite on http://localhost:5173
make test
```

`go run . -sim` starts a fake GRBL controller, so the whole UI works without a laser.

## Documentation

User docs live in `docs/` (VitePress) and are published to GitHub Pages. The screenshots are generated by the Playwright tests in `e2e/` against the simulator: `make e2e` (needs `make ui` first), `make docs-dev` to preview. The README header image is the one committed screenshot (`docs/assets/readme-header.png`); refresh it with `make readme-shot` after UI changes.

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
