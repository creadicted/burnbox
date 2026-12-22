# Changelog

All notable changes to this project are documented here. The current version is in `VERSION`.

## [0.6.0]

- Draw on the bed: new tools Rectangle (R), Ellipse (E) and Line (L) in the tool bar. Drag on the bed to draw; it snaps to the grid and objects like everything else, and Shift keeps a square, a circle or a 45 degree line. The *Cut / Engrave* switch above the bed sets what the next shape does (or what the selected shape does). With the Select tool, click a shape's outline to select it, drag or use the arrow keys to move it, Delete to remove it, Ctrl+Z to undo. Drawing on top of an opened SVG turns its shapes into editable ones.
- Drawings that are edited save as SVG with red (cut) and blue (engrave) strokes; *Save current* writes over the stored copy of a drawing you opened or saved before instead of making a new one.
- Fixed in the same change: drawing right after a finished burn would have locked the workspace.
- Not yet: text, free-form paths, resizing and rotating shapes (see `tasks.md`).

## [0.5.0]

- Drawings: SVG files stored on the Pi, next to `burnbox.json` in a `drawings` folder. The new *Drawings* button in the tool bar (key D) lists them with a thumbnail; open one on the bed (you still choose what each colour does), rename, export (download the SVG, which also opens in Inkscape) or delete it. *Save current* stores the SVG the job on the bed was made from, and *Upload SVG* adds a file without placing it. Files with scripts or external references are refused. API: `GET/POST /api/drawings`, `GET/PUT/PATCH/DELETE /api/drawings/{id}` (`?download=1` to export). Drawing and editing on the bed come next (see `tasks.md`).

## [0.4.12]

- Changelog: the entries for 0.4.5 to 0.4.11 below were missing, so the automatic release refused to publish those versions (`release-check.sh` fails when `CHANGELOG.md` has no entry for `VERSION`). They are written down here, and 0.4.12 is the first release after 0.4.4; its notes cover everything since.

## [0.4.11]

- The power and speed the test grid labels (titles and numbers) are burned with can be set: *Labels* in the guide's *Test grid* tab, for the standard and the custom boards (defaults stay 40 % and 3000 mm/min). Later rounds and Start over keep them. API: `label` (`power` %, `speed` mm/min) in `POST /api/testgrid`, `labelPower`/`labelSpeed` in the grid, `TestGrid.WithLabels`.

## [0.4.10]

- The labels of a test grid on the bed preview are readable: they were drawn 0.25 px thin in the blue of the engrave lines and nearly vanished on the bed; now they are 1.2 px in the ink colour of the bed (dark on wood, light on a dark material or the plain bed) until burned.

## [0.4.9]

- Custom test grids: pick **Custom** in the guide's *Test grid* tab and build the test yourself. Set a base block (power, speed, passes; for example 50 % and 2 passes at a sensible speed) and let one or two settings step up and down beside it, across and/or down, with the step and the number of squares below (−) and above (+) the base block (up to 9 per direction). A single row is possible. The preview outlines the base block and a test that would leave a setting's limits is refused with the reason. Round 1 is placed like the standard boards, picking and refining work the same (steps halve, passes stay whole, the range moves past an edge you picked, and the base moves back inside 1 to 100 % power) and Start over begins the same custom test again. New `POST /api/testgrid/custom` (preview) and `custom` in `POST /api/testgrid`; boards of any size are laid out (`internal/gcode/customgrid.go`), engrave squares now repeat for their passes.
- The standard cut board varied only speed and passes at a fixed power, so on 4 mm plywood nearly every square looked alike; the custom test is for finding the real range.

## [0.4.8]

- Fix: while a test grid burned, the preview marked squares as burned far ahead of the laser (with *Both*, the cut grid already looked burned while the engrave grid was still running). Progress is the share of G-code lines sent, but every square counted the same in the preview, although the engrave squares are about 95 % of the lines. The server now says where in the program each square and the labels end (`progress` and `labelsDone` in the grid, from `TestGrid.GenerateMarked`) and the bed uses that; burned cut squares also turn dark. Test: `TestTestGridMarks`.

## [0.4.7]

- The test grid is smaller again: 5 mm squares with 1.5 mm gaps and smaller labels, about 42 × 42 mm per board (92 × 42 mm for *Both*; was 52 × 53 and 116 × 53 mm). Boards sit 4 mm apart.
- Picking and refining moved from the guide into the workspace, so the Place, Frame, Burn flow is not interrupted: click a square on the bed (also after the burn) and the new *Test grid, round N* panel in the inspector shows its settings with **Refine around it**, **Save as Cut / Engrave lines** and **Start over**. The finished-burn card says to pick the best square. The guide's *Test grid* tab now only explains the test and starts round 1.
- *Start over* (and *Burn a new test grid* in the guide) places the new round 1 after the boards on the bed (`POST /api/testgrid` with `next`), instead of burning over them.

## [0.4.6]

- The test grid is now an iterative, small test instead of one big 10 × 10 board. Round 1 is 5 × 5 squares, centred on the engrave lines and cut values of the selected material. Engrave squares vary power across and speed down; cut squares now vary passes across and speed down, since passes decide a plywood cut. Pick the best square and press **Refine around it** (`POST /api/testgrid/refine`): the next board has finer steps (half the power step, the square root of the speed ratio) centred on that square, or the same steps shifted past the edge when the pick was on the edge of the grid (power stays within 5 to 100 %). Boards are placed to the right of the last one, wrapping to a new row behind it, and refused when the bed is full. The first board goes in the front left corner. Titles carry the round (*ENGRAVE 2*), speeds under 10 mm/s show one decimal. Tests in `internal/gcode/gcode_test.go` and `internal/server/testgrid_test.go`.

## [0.4.5]

- Reconnect now finds the laser again when its USB port was renamed (for example `/dev/ttyACM0` became `ttyACM1` after a replug or restart). It rescans the ports and uses the saved one if it exists, otherwise the one port that looks like a laser, and says so; with several candidates it asks you to pick one in the Machine screen. Before, it retried the saved, missing port and appeared to do nothing. The same fix applies to the Reconnect button in the camera calibration. Helper: `ui/src/lib/reconnect.ts`.

## [0.4.4]

- Alarm and error codes from the controller now come with their meaning: the full GRBL 1.1 alarm list (1 to 9, with homing failures told apart, for example 9: could not find the limit switch within the search distance) and more `error:n` codes. Firmware that reports the alarm in the status line (`Alarm:9`, as the Ortur 1.1f does) is covered too, not only `ALARM:n` lines. Unknown codes are shown as they are, since other firmwares number them differently. Tests in `internal/grbl/text_test.go`.

## [0.4.3]

- The bed preview of a test grid now shows the burned labels (titles, axis names, power and speed numbers) next to the squares. They were always burned, but only the squares were drawn. The grid JSON carries them as `labels`.

## [0.4.2]

- Automatic releases: `.github/workflows/auto-release.yml` runs on every push to `main`; when `VERSION` changed and the tag `vX.Y.Z` does not exist, it creates the tag and calls `release.yml`, which builds and publishes the GitHub Release (archives, `.deb` packages, Windows installer, `SHA256SUMS`, changelog entry as notes). A `VERSION` that is not `X.Y.Z`, or a missing `CHANGELOG.md` entry, fails the run instead of releasing. It can also be started by hand to publish the current `VERSION` when its tag is missing. `release.yml` is now callable (`workflow_call`, input `tag`) and still starts from a `v*` tag pushed by hand, because a tag pushed with the workflow token does not start other workflows. The decision lives in `packaging/release-check.sh`, tested by `packaging/release-check.test.sh`.

## [0.4.1]

- Version bump only; no functional changes.

## [0.4.0]

- Test grids now follow the familiar test board: 10 × 10 squares, power 10 to 100 % across, speed down (engrave 25 to 250 mm/s, cut 2 to 20 mm/s, one pass), with the titles, axis names and numbers burned next to the squares by a small built-in stroke font (`internal/gcode/strokefont.go`). New *Both* option places the cut and engrave grids side by side on one board (about 236 × 109 mm). Grids larger than the bed are refused. Engrave grids burn first, then the labels, then the cut grid.
- `GET/POST /api/testgrid` accept `mode=both`; the grid JSON now has `sections` and the board `width` and `height`.

## [0.3.0]

- Camera calibration in its own full-screen view that covers the whole app (Device settings, Camera, *Calibrate camera…*, the Machine sheet, or the *Calibrate* / *Edit calibration* chip next to Fit bed while the camera view is on). Zoom the picture with the buttons or Ctrl + wheel; *Hide panel* gives the picture the full width. Lay the printed mat (30 x 20 dots, spacing, dot width and lower-left position editable in 0.05 / 0.1 mm steps) on the bed and click its corner dots in a camera snapshot. The fit (perspective plus two radial distortion terms, `ui/src/lib/calibration.ts`) shows its average error in mm.
- Calibration profiles: several named calibrations are kept in `burnbox.json` (`camera.calibrations`, the one in use is `camera.activeCalibration`; `camera.calibration` is the active profile's copy, derived by the server) so old ones are not lost. The calibration view has a profile bar: pick a profile, rename it, *Use this profile*, *Delete*, *Save changes*, *Save as new*, or start a *New profile*. Each profile keeps its mat description and every picked dot, so it can be reopened and edited after a restart or redeploy (up to 20 profiles). A calibration saved before profiles existed becomes the first profile, but has no dots to edit. Changing the camera drops the active profile but keeps all profiles. Clearing values is sent as `null` / `''` because the server merges a saved configuration into the stored one.
- Review fixes: saving the configuration now decodes into a deep copy, so a rejected (or racing) save can no longer overwrite the live calibration profiles, their dots or the materials; a camera restart waits for the previous ffmpeg to exit before starting the replacement, so the device is free (changing size or frame rate while watching no longer risks "device busy"); the calibration view shows the **Stop** button while the head moves, a job runs or the laser fires, and Esc stops motion first (it only closes the view when nothing moves). Tests: `TestDeepCopyConfigSharesNothing`, `TestCameraRestartWaitsForPreviousCapture`.
- Review fixes (2): a profile made for another camera resolution is carried over when the picture has the same shape (its dots are scaled, with a note) and its dots are dropped when the shape differs, both when the view opens and when you switch profile, and *Use this profile* asks before using one made for another shape; the mat-position actions (*It is under the laser*, *Lower-left dot is under the laser*, *Check with the laser*) need the laser to be homed **and idle**, an armed check is cancelled as soon as the head moves, and a check refuses a snapshot taken at another head position; Space no longer pans while a button, link, tab or field has the keyboard focus (it presses the control, as usual); when the calibration cannot be applied (no WebGL, or a camera on another address that does not allow reading its picture) the Bed shows a warning banner and the chip reads *Raw (not calibrated)* instead of claiming *Calibrated*.
- Docs: a new Camera calibration page (`docs/calibration.md`, in the Setup sidebar) covering the mat, the steps, the view, orientation, profiles, zoom, copy table, troubleshooting and where it is stored; the Machine page and README link to it.
- Zoom in the calibration view: the mouse wheel (or a pinch) zooms around the pointer up to 12×, the − / + buttons and the keys `-`, `+`, `0` (fit) zoom around the middle, and the picture is moved with a right-drag, a middle-drag or Space + drag (plain left-drag still places and moves dots, and a pan never places one). Markers stay a readable size while zooming.
- Orientation: a camera can show the bed mirrored or turned, and dots numbered the wrong way round fit just as well (the head then appears in the wrong corner of the calibrated picture). The Dots tab has *Check with the laser*: click where the laser head really is in the picture and Burnbox tries every numbering (as picked, rows flipped, columns flipped, turned 180°), says which one puts the head where the controller says it is and offers *Apply*. *Flip rows*, *Flip columns* and *Turn 180°* relabel the picked dots directly, and the Mat tab explains that column 1, row 1 is the front-left dot near where the head goes when homed. While marking the laser, the dot markers are click-through.
- *Copy table* copies the calibration as text (mat, fit, homography, laser position and where it appears, then one line per dot with mat position, pixel and error in mm) for bug reports; it also works over plain http, where the clipboard API is unavailable.
- Fix: saving any configuration (a calibration, a profile rename or delete, the camera settings) stopped the camera's ffmpeg and left open viewers hanging, so the live picture went dead until the page was reloaded. The camera now only restarts when what it captures changes (device, size, frame rate), and when it does restart while someone is watching, the stream resumes by itself. Test: `TestCameraConfigureKeepsStreamForUnrelatedChanges`.
- Renaming a profile: edit the name in the profile bar and press *Rename* (or Enter). It saves the name only, so it also works for a profile that has no dots to refit.
- The calibration header has a *Reconnect* button while the laser is offline (same as the top bar's), so the laser tools can be brought back without leaving the view.
- Homing: the calibration header always shows the laser position or *not homed* and has a Home button, and the laser tools (crosshair, *Move laser here*, *It is under the laser*) stay off until the laser is homed, because the position the controller reports before homing means nothing. The laser controls have their own *Laser* tab.
- Find all dots: after the four corners, Burnbox finds every dot of the mat in the snapshot (light blobs on the dark mat, sized from the dot width, 6.15 mm for the Ortur mat) and refits from all of them. On a real photo of the Ortur mat it matched 599 of 600 dots in 0.2 s. Needs a camera picture the browser may read (the built-in USB stream always is); otherwise place the points by hand. The lower-left dot position defaults to a mat centred on the bed, or can be taken from the laser position.
- With a calibration set, the camera underlay (`C`) is re-rendered through a WebGL shader in bed millimetres, so the picture lines up with the grid and rulers. Cameras on another origin that block pixel access, or browsers without WebGL, fall back to the plain picture. The calibration replaces the 90 degree rotate preference.
- The modal has *Mat setup* (mat form, position on the bed, laser controls) and *Dots* tabs beside a large picture; the Dots tab lists every dot (column,row, mat position, fit error in mm, remove) and placed dots are labelled in the picture (up to 60). Moving the laser: the Laser tab's controls (position fields, jog pad with Home, step, speed, continuous) are now the shared `LaserMove` component, plus Park at back/front; the snapshot refreshes when the head stops so the gantry no longer hides the mat. `Sheet` gets a `full` size.
- Use the laser as ground truth: the picture shows where the calibration puts the laser head (green crosshair); select a dot and *Move laser here* to check it, or jog the head over any dot and press *It is under the laser* to set the mat position from it (the picked dots are kept and the fit follows). Lower-left X/Y edits keep the dots too.
- Camera view toggle: with a calibration, a chip next to Fit bed switches the camera underlay between *Calibrated* (adjusted to the bed) and *Raw picture* (as the camera sends it).
- Changing the camera (USB device or URL) clears its calibration, since it only describes the camera it was made for. The lens-distortion inverse uses Newton's method (in the code and in the shader), so strong distortion round-trips exactly, and the underlay renders MJPEG streams that never report as complete.
- Tests: `npm test` in `ui/` (fit recovery from synthetic points, dot detection on a rendered mat), `internal/server` validation test.

## [0.2.1]

- README header screenshot, committed as `docs/assets/readme-header.png` (2x, night scheme, job centred on the bed). It is the only tracked screenshot; `make readme-shot` regenerates it through `e2e/tests/readme.spec.ts`, which is skipped in normal e2e runs so CI never rewrites it.

## [0.2.0]

- Release pipeline: pushing a `v*` tag that matches `VERSION` runs `.github/workflows/release.yml`, which builds archives (Linux, macOS, Windows), Debian packages (arm64, amd64), a Windows installer (Inno Setup, `packaging/windows/burnbox.iss`) and `SHA256SUMS`, and publishes a GitHub Release with the changelog entry as notes. `make dist` builds the archives and `.deb` locally.
- Debian package (`packaging/nfpm.yaml`): `/usr/bin/burnbox`, systemd service running as a `burnbox` user (groups `dialout`, `video`), config in `/var/lib/burnbox/burnbox.json` that survives upgrades and removal (deleted on `purge`).
- `install.sh`: one-line install for Raspberry Pi OS / Debian / Ubuntu that downloads the latest release `.deb`, verifies its checksum and installs it (`BURNBOX_VERSION` pins a version).
- Docs: new Install page (Raspberry Pi step by step, Windows, macOS/Linux); README restructured (Install, Deploy a development build, Release).

## [0.1.2]

- Playwright e2e setup in `e2e/` (runs against `-sim`, 1440x860) that saves documentation screenshots to `docs/public/screenshots/`; `make e2e`. Tests cover place, frame, burn (pause, done), operations, material picker, Machine, Materials, guide and the Workshop scheme: 14 screenshots.
- Documentation site in `docs/` (VitePress) using those screenshots; `make docs`, `make docs-dev`. `.github/workflows/docs.yml` runs the tests on PRs and deploys to GitHub Pages from `main` (set Pages source to GitHub Actions once).

## [0.1.0]

- UI redesign from the handoff in `ref/`: one workspace (top bar with Place, Frame, Burn steps, material and machine chips, tool bar, bed, inspector with run bar, status bar), night scheme by default and a light Workshop scheme (`bb-scheme`), new design tokens, Geist type, numbers in mono.
- New bed: rulers, material colour with grain or a plain plate, grid and snap toggle, pan and zoom (wheel, Space + drag), measure tool, corner handles to scale a job, camera underlay, white crosshair head (orange when firing, amber when paused). Undo for job moves and resizes. Burned parts are drawn over in char while a job runs.
- Move laser tool (`J`): click the bed to send the head to that point (refused when offline, unhomed or busy; the Laser tab opens too). Inspect tool (`I`): click a path, an image or a test square to see its operation, power, speed, passes, length, size, burn order and time.
- Inspector: file row, Job position tab (X, Y, W, centre on bed, move to laser) and Laser tab (position fields, 3 x 3 jog pad, saved positions, hold to fire). Operation rows with per-job power, speed and passes and a live estimate.
- Place, Frame and Burn are real steps again: the step buttons in the top bar (and Next/Back in the run bar) switch between them. Place: position and edit the job. Frame: trace the outline (or a drawn zone). Burn: pre-flight checks and hold-to-start. The job is frozen after Place (go back to move it); a running frame or job pins the step.
- Run bar for every state: pre-flight checks, Frame, hold-to-start, burn progress with an engrave/cut bar and step text, pause, done ("did it cut through?" with an extra-pass suggestion). Red Stop whenever the head moves; `Esc` stops.
- Materials: ten seeded starting presets (including Plywood 4 mm, which existing configs receive once) (`config.presets`, `activePreset`; an existing single preset is migrated), material picker, create your own, operations a material cannot do are switched off. `GET/POST/DELETE /api/presets`, `POST /api/presets/active`.
- Per-job operation overrides (`POST /api/job/ops`) that regenerate the G-code and the estimate; designs now keep their raster data on the server and paths in burn order.
- Machine sheet replaces the setup wizard: serial ports, simulator, disconnect (`POST /api/setup/disconnect`), controller checks with one-click `$32`/`$22` fixes (`POST /api/setup/grbl`, allowlisted), frame power and camera.
- Device settings and Preferences are one Settings sheet laid out like the guide (tabs on top, sections on the left, Save at the bottom); the old full-page settings screens are gone.
- Materials sheet (pencil button next to the material chip, or "Edit values" in the picker): the material list on the left, the selected material's settings on the right (operations, air assist, line interval, overscan, note), with rename, New material, Duplicate and Delete. Use this material sits next to Save. In the material picker, the hovered material shows Edit (opens the sheet on it) and Duplicate buttons.
- Settings guide with basics (simulator for plywood), starting values, a test grid (`GET/POST /api/testgrid`, loaded as a normal job so Frame, Start and Stop apply) and a fix-it table.
- Status bar with firmware, port, bed, live `S`, air and watching browsers (`watchers` in the state). Simulator now keeps `$` settings.
- Library: new `Sheet`, `Toast`, `NumField`; `ProgressBar` with segments; `Segmented` with icons and mono; `JogPad` is now a 3 x 3 grid.
- Open work is tracked in `tasks.md`.

## [0.0.9]

- New Move panel modelled on LightBurn's Move window, kept compact: live X/Y readout, a round jog pad with Home in the middle, distance presets (0.1, 1, 10, 50 mm), jog speed (in your speed unit), go to X/Y, saved positions (kept in the browser) and Unlock.
- Continuous jog toggle: the head moves while a direction button is held and stops on release. Alt + arrow keys jog too (plain arrows still nudge the job on the bed).
- Fire button for focusing and positioning: hold to fire at 0.5 to 10 % power. The laser switches off on release, and by itself 3 s after the last signal if the browser disappears. New `POST /api/fire` and `/api/fire/off`; Stop also switches it off.
- Go to position and continuous jog are bounded by the bed; positions outside it are refused.
- New library components `JogPad` and `Switch` with stories.

## [0.0.8]

- Frontend restructured: `ui/src` is now split into `components/` (reusable library), `features/` (workspace, setup, settings, version) and `lib/` (API client, importers, prefs, machine hook). Global stylesheet replaced by design tokens in `styles/base.css` plus CSS next to each component.
- New component library (`ui/src/components`): Button, IconButton, Card, Badge, Pill, Banner, Modal, ProgressBar, Stepper, SideMenu, Collapsible, Input, Select, Textarea, Field, Checkbox, Radio, Fieldset, Segmented, PickList, Form, Stack, Columns, Page, Dropzone, ToolButton and CheckList. All screens now use them.
- Storybook (`npm run storybook` in `ui/`, or `make storybook`) with a story for every component.
- Icons are Tabler icons (`@tabler/icons-react`) instead of unicode glyphs, collected in `components/icons.ts`.
- No behaviour changes; small visual touch-ups (icons, hints sit directly under their field).

## [0.0.7]

- Device settings: new Basic settings section modelled on LightBurn's Basic Settings tab.
- Job checklist (own sub-entry under Basic settings in the menu): optional, editable list (default: lid closed, air assist, exhaust fan, eye protection) that must be fully ticked before Start is enabled.
- Return to finish position: after a job the laser is switched off and the head goes to a chosen bed position (refused if outside the bed).
- Frame continuously: Frame and Zone repeat the outline (up to 100 laps) until Stop.
- Framing uses dynamic laser power (M4) so the laser never fires while the head is standing still, which triggered the controller's fire alert; continuous laps keep the laser armed instead of switching it off and on at every lap.
- Basic settings layout: checkboxes sit inline with their labels, sections have headings with dividers, and the Start checklist is a tidy list of rows.
- Device settings forms: higher contrast (brighter labels and help text, darker inputs with visible borders, white section headings), wider form column, larger checkboxes and help text aligned under its checkbox.
- Framing power and speed are editable in device settings (0 % = dry run).
- Air assist command selectable between M7 and M8 (default M8).
- Fast whitespace scan: blank stretches of image engraves run at a separate, faster speed.

## [0.0.6]

- Device settings (Laser, Camera) and Settings (Units & Grid) are separate screens, each with a menu on the left and one Save; the setup wizard is now only the first-run flow (Laser, Camera).
- Laser model setting (10 W: 300 × 210 mm, 20 W: 300 × 190 mm) with a warning when the controller reports a different work area.
- Auto-home option: home once after the laser connects (needs `$22=1`).
- Settings sections modelled on LightBurn: Units & Grid (speed units mm/min, mm/s, in/min, in/s; length units; grid contrast and spacing), Snapping (snap to grid / objects with distances, click selection tolerance), Move increments (arrow-key nudging of the job with Ctrl/plain/Shift steps) and Camera view (black and white, rotate 90°).
- Device settings: Work area section with editable size (or the controller's `$130`/`$131`) and the machine origin corner; generated and imported G-code, zone, frame and jogging are converted to the chosen corner (arcs included).
- Zone tool in a new tools sidebar: drag a zone on the bed and Run zone traces its edges (replaces Start while a zone is placed).
- Zone, Frame and Start require homing first when homing is enabled, so moves never run relative to an unknown head position.
- Camera view: hover pause button (centered) with a paused badge in the corner.
- Device settings open from a cog next to the status in the header; the laser can be given a name (e.g. "Ortur R2") that replaces the serial port there, followed by the laser model in grey, e.g. "(10W)".
- Version moved from the footer to the header; bed view marks the front-left home corner and the front edge.

## [0.0.5]

- Material settings moved out of the setup wizard (now Laser and Camera only) into a collapsible Material card in the app, saved on its own.

## [0.0.4]

- Camera step hides the Raspberry Pi's built-in codec/ISP video nodes (bcm2835-*), with a Show button to list them anyway.

## [0.0.3]

- Setup: laser and camera steps use a two-column layout (devices on the left, live output on the right); Refresh highlights newly detected devices and says when nothing new was found.

## [0.0.2]

- Show the current version in the app footer (read from `VERSION` at UI build time).
- Footer Refresh button, plus a web worker that polls `/api/version` and offers a reload when a new version is deployed.
- Camera step: Refresh button to rescan camera devices.
- Setup: prominent Refresh button with scanning state for newly connected lasers, and a work-area preview showing the laser head position once connected.

## [0.0.1]

- Initial tracked version: Burnbox web control app for the Ortur R2 with setup wizard, SVG/image/G-code import, job placement, frame/start/pause/stop, live status, camera, and Pi deploy targets.
