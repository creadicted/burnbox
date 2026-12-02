# Changelog

All notable changes to this project are documented here. The current version is in `VERSION`.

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
