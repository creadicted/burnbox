# Tasks

Follow-ups from the 0.1.0 redesign (handoff in `ref/`). Each task says what is missing and why. Items marked **Needs refinement** have a draft to discuss before building.

## Open

### Draw and edit on the bed
Drawings (0.5.0) are stored and opened, but not edited: the bed only moves and scales the placed SVG, and *Save current* stores the original file. Plan in `~/.claude/plans/add-a-support-for-staged-thimble.md`, phase 2.
- Draft: an editable document model (`ui/src/lib/doc.ts`: rect, ellipse, line, polyline, text in mm, stroke colour = operation) drawn by the Bed, tools R/E/P/T, select with handles and undo, saved back with `PUT /api/drawings/{id}` plus a dirty flag. Clipper (WASM) for offset and boolean operations later.

### Burn progress is approximate
The percent is `acked / total` G-code lines and the engrave/cut split and the "pass N of M" text come from estimated phase weights (`ui/src/lib/progress.ts`). Long slow cuts have few lines, so the percent can jump. The char overlay also assumes paths finish in the order the server sends them.
- Draft: add `Analysis.Timeline` (cumulative seconds at ~256 line checkpoints) and phase boundaries (line index per phase and pass) from `gcode.Generate`, and drive percent, time left, bar segments and the overlay from them.

### Fonts load from Google Fonts
`styles/base.css` imports Geist from fonts.googleapis.com. A Pi in a garage without internet falls back to the system font.
- Draft: self-host Geist and Geist Mono (woff2 in `ui/public/fonts`, `@font-face`, no external request).

### Pre-flight checks are not saved per material
Ticks live for the session and reset on reconnect or a material change, as specified. The custom checklist from Device settings replaces the three default chips, without icons.
- **Needs refinement:** should the default chips be configurable (names, how many), and should "Air on" be checked automatically from the preset's air assist?

### Reset a material to its starting values
The Materials sheet can edit, rename, create and delete, but a seeded preset cannot be reset to its original numbers.

### Test grid has no burned labels
The grid burns 25 (engrave) or 15 (cut) squares; row and column values are only labelled on screen in the guide. After burning you need the guide open (or a photo) to map a square back to its power and speed.
- Draft: burn a tiny vector font above and left of the grid (digits only, engraved with the preset's line power), or number the squares 1 to 25 and show the table in the guide.

### Camera
The camera underlay can be calibrated by clicking a printed mat in a snapshot (Settings, Camera calibration); the fit is a homography plus radial distortion. The old pause/resume button was dropped.
- Next: fully automatic detection without the four clicks (the mat logo gives orientation), optionally burn a dot pattern with the laser instead of using a mat, a Playwright test with a synthetic distorted camera image, and whether to keep the pause button.

### Scale for G-code and rasters after reload
W and the corner handles scale SVG designs. G-code and test grids keep their size. A raster can only be rescaled in the session where it was imported (the source image is kept in memory, not on the server).
- Draft: keep the source image on the server (or in IndexedDB) so rescaling survives a reload.

### Phone layout pass
The layout stacks below 860 px and was only checked at 390 px wide in a headless browser. Needs a real-device pass at 390 and 720 px (tool bar scroll, material picker, sheets, hold-to-start with touch).

### Unlock and alarm
Alarms show as a pinned banner with Home and Unlock above the bed, as specified, but there is no alarm text in the machine chip beyond "Alarm". 
- Draft: show the alarm code and a one-line explanation in the chip popover.

### Settings guide: line interval and overscan editing
The guide explains line interval and overscan; they can now be edited in the Machine sheet's Material column, but the guide has no "apply this value" button.

## Done in 0.1.0
See `CHANGELOG.md`.
