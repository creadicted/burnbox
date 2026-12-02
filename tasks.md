# Tasks

Follow-ups from the 0.1.0 redesign (handoff in `ref/`). Each task says what is missing and why. Items marked **Needs refinement** have a draft to discuss before building.

## Open

### Burn progress is approximate
The percent is `acked / total` G-code lines and the engrave/cut split and the "pass N of M" text come from estimated phase weights (`ui/src/lib/progress.ts`). Long slow cuts have few lines, so the percent can jump. The char overlay also assumes paths finish in the order the server sends them.
- Draft: add `Analysis.Timeline` (cumulative seconds at ~256 line checkpoints) and phase boundaries (line index per phase and pass) from `gcode.Generate`, and drive percent, time left, bar segments and the overlay from them.

### Fonts load from Google Fonts
`styles/base.css` imports Geist from fonts.googleapis.com. A Pi in a garage without internet falls back to the system font.
- Draft: self-host Geist and Geist Mono (woff2 in `ui/public/fonts`, `@font-face`, no external request).

### Device settings and Preferences are still the old pages
They open from the Machine sheet and use the new tokens, but their layout is the old side menu.
- **Needs refinement:** fold them into the Machine sheet (tabs?) or keep them as separate sheets? Decide which settings belong in the main flow (checklist, finish position, units) and which are rare.

### Pre-flight checks are not saved per material
Ticks live for the session and reset on reconnect or a material change, as specified. The custom checklist from Device settings replaces the three default chips, without icons.
- **Needs refinement:** should the default chips be configurable (names, how many), and should "Air on" be checked automatically from the preset's air assist?

### Material management in the UI
The API can delete a material (`DELETE /api/presets?name=`) and the guide/picker can create one, but there is no UI to rename or delete one, and no way to reset a seeded preset to its starting values.
- Draft: a menu per material in the picker (Rename, Duplicate, Delete, Reset to starting values).

### Test grid has no burned labels
The grid burns 25 (engrave) or 15 (cut) squares; row and column values are only labelled on screen in the guide. After burning you need the guide open (or a photo) to map a square back to its power and speed.
- Draft: burn a tiny vector font above and left of the grid (digits only, engraved with the preset's line power), or number the squares 1 to 25 and show the table in the guide.

### Camera
The camera is an underlay only. The old pause/resume button was dropped, and there is no alignment or perspective correction, so the picture only lines up with the bed if the camera is mounted square.
- **Needs refinement:** camera calibration (four corner points, lens distortion) and whether to keep the pause button.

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

### Zone tool
The old "Zone" (frame an area you draw) is kept as an extra tool (`Z`) because it was existing behaviour, although it is not in the mockup's tool bar. Decide whether it stays.

## Done in 0.1.0
See `CHANGELOG.md`.
