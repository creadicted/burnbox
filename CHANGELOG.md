# Changelog

All notable changes to this project are documented here. The current version is in `VERSION`.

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
