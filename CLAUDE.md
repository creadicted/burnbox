# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Burnbox is a web control app for an Ortur R2 (GRBL) laser: a Go backend (serial + HTTP) with an embedded React/Vite UI, deployed as a single binary, typically on a Raspberry Pi. See `README.md` for features and deploy details.

## Commands

- `make dev` — backend with simulated laser (`go run . -sim`, :8080) plus Vite hot reload (:5173, proxies `/api` to :8080). Use this to work without hardware.
- `make test` — `go test ./internal/...` (only `internal/gcode` has tests). Single test: `go test ./internal/gcode -run TestName`.
- `make e2e` — Playwright tests in `e2e/` against `-sim` (needs the UI built); they also write the documentation screenshots to `docs/public/screenshots/` (gitignored). `make docs` builds the VitePress site in `docs/`, `make docs-dev` previews it. `make readme-shot` refreshes the one committed screenshot, `docs/assets/readme-header.png` (README header). Changing UI labels/aria text can break the tests; update both.
- `make build` — `npm ci && npm run build` in `ui/`, then `go build -o burnbox .`.
- `make storybook` — Storybook for the component library on :6006 (`npm run build-storybook` for a static build).
- `cd ui && npm run lint` (oxlint); `npm run build` also type-checks (`tsc -b`).
- `make dist` — `packaging/build-release.sh`: archives and `.deb` packages in `dist/` (what `.github/workflows/release.yml` publishes, plus a Windows installer from `packaging/windows/burnbox.iss`; `.github/workflows/auto-release.yml` tags and releases `v<VERSION>` automatically when a push to `main` changes `VERSION` — merging a PR therefore publishes a release, so the `CHANGELOG.md` entry must exist; a `v*` tag matching `VERSION` pushed by hand also releases). `install.sh` is the one-line Pi installer that downloads the release `.deb`. The `.deb` runs as user `burnbox` with config in `/var/lib/burnbox`, unlike `make deploy` (`/opt/burnbox`, user `pi`).
- `make pi` / `make release` — cross-compile (CGO disabled) binaries; `make deploy PI=user@host` (first install) / `make redeploy` (binary only) push to a Pi over ssh.
- Flags: `-config` (default `burnbox.json`), `-sim`, `-listen`.

## Architecture

- **UI is embedded**: Vite builds into `internal/server/dist` (gitignored except `.gitkeep`), which `internal/server/server.go` embeds via `//go:embed all:dist`. The UI must be built before `go build` shows a real frontend; `go run . -sim` alone serves an empty UI, hence Vite in `make dev`.
- `main.go` — flags, loads/creates `burnbox.json` (written by the Machine sheet; `burnbox.json` is gitignored, `burnbox.example.json` is the tracked default used by deploy), wires the machine and server.
- `internal/grbl` — `Machine` owns the serial connection (via an `Opener`, swappable at runtime with `SetOpener`, so setup can switch between real port and simulator), parses GRBL status, runs a character-counting streamer for jobs, and fans out `State` snapshots to subscribers (`Subscribe`). `sim.go` is a fake GRBL controller used by `-sim`. Stop = feed hold then soft reset. Port enumeration has per-platform files (`ports_*.go`).
- `internal/gcode` — analysis/translation of incoming G-code, and `generate.go` turns designs (SVG vectors, dithered raster images) into G-code. Jobs order engrave first, then cuts, inner contours before outer. Jobs that would leave the bed (overscan included) are rejected before sending.
- `internal/server` — HTTP API (materials in `presets.go`: `Config.Presets` plus the active copy `Config.Preset`; per-job operation overrides via `POST /api/job/ops`; `POST /api/testgrid`; `POST /api/setup/grbl` allowlist), server-sent events streaming machine state to all browsers, setup endpoints, and camera streaming (`camera.go`: USB via ffmpeg on Linux, or a network camera URL).
- `ui/src` — React 19 + TypeScript, laid out as:
  - `components/` — the reusable component library (Button, Field, Modal, …). One folder per component with its `.tsx`, `.css` and `.stories.tsx`; import from `components/index.ts` only. Components know nothing about the API or the machine. Icons are Tabler (`@tabler/icons-react`), re-exported from `components/icons.ts`; add new ones there. Add a story whenever you add or change a component.
  - `features/` — screens built from the library: `workspace/` (the whole app shell: TopBar, ToolBar, Bed, Inspector with Job position/Laser tabs and operation rows, RunBar, MaterialPicker, StatusBar; `useLaser` owns jog/fire/saved positions), `machine/` (Machine sheet: laser, camera), `materials/` (Materials sheet: list plus editor), `guide/` (Settings guide sheet incl. test grid), `settings/` (Settings sheet with Device settings and Preferences tabs, opened from the Machine sheet; reuses `setup/` Laser and Camera steps), `version/`.
  - `lib/` — non-UI code: `api.ts` (HTTP client), `useMachine.ts` (SSE state stream), `importers.ts` (SVG/image/G-code input), `progress.ts` (burn phases and progress), `scheme.ts` (night/day), `useHold.ts`, `prefs.ts`, `format.ts`.
  - `styles/base.css` — design tokens for both schemes (`data-scheme="day"` on `<html>`), reset and small utilities (`.muted`, `.small`, `.row`, `.grow`, …). Component CSS lives next to the component.

## Notes

- This drives a real 20 W laser; changes to streaming, stop/pause, bounds checks or power/feed generation in `grbl`/`gcode` are safety-relevant — verify against `-sim` and keep the bounds refusal intact.
- The deploy target installs to `/opt/burnbox` with the systemd unit in `deploy/burnbox.service`; redeploys preserve an existing `burnbox.json`.

- Open follow-ups for the redesign live in `tasks.md`.

## Workflow

- Every session is its own pull request.
- Every PR must bump the version in `VERSION` (semver, starting at `0.0.1`) and add a matching entry at the top of `CHANGELOG.md` describing the change.
