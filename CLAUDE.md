# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Burnbox is a web control app for an Ortur R2 (GRBL) laser: a Go backend (serial + HTTP) with an embedded React/Vite UI, deployed as a single binary, typically on a Raspberry Pi. See `README.md` for features and deploy details.

## Commands

- `make dev` — backend with simulated laser (`go run . -sim`, :8080) plus Vite hot reload (:5173, proxies `/api` to :8080). Use this to work without hardware.
- `make test` — `go test ./internal/...` (only `internal/gcode` has tests). Single test: `go test ./internal/gcode -run TestName`.
- `make build` — `npm ci && npm run build` in `ui/`, then `go build -o burnbox .`.
- `cd ui && npm run lint` (oxlint); `npm run build` also type-checks (`tsc -b`).
- `make pi` / `make release` — cross-compile (CGO disabled) binaries; `make deploy PI=user@host` (first install) / `make redeploy` (binary only) push to a Pi over ssh.
- Flags: `-config` (default `burnbox.json`), `-sim`, `-listen`.

## Architecture

- **UI is embedded**: Vite builds into `internal/server/dist` (gitignored except `.gitkeep`), which `internal/server/server.go` embeds via `//go:embed all:dist`. The UI must be built before `go build` shows a real frontend; `go run . -sim` alone serves an empty UI, hence Vite in `make dev`.
- `main.go` — flags, loads/creates `burnbox.json` (written by the setup wizard; `burnbox.json` is gitignored, `burnbox.example.json` is the tracked default used by deploy), wires the machine and server.
- `internal/grbl` — `Machine` owns the serial connection (via an `Opener`, swappable at runtime with `SetOpener`, so setup can switch between real port and simulator), parses GRBL status, runs a character-counting streamer for jobs, and fans out `State` snapshots to subscribers (`Subscribe`). `sim.go` is a fake GRBL controller used by `-sim`. Stop = feed hold then soft reset. Port enumeration has per-platform files (`ports_*.go`).
- `internal/gcode` — analysis/translation of incoming G-code, and `generate.go` turns designs (SVG vectors, dithered raster images) into G-code. Jobs order engrave first, then cuts, inner contours before outer. Jobs that would leave the bed (overscan included) are rejected before sending.
- `internal/server` — HTTP API, server-sent events streaming machine state to all browsers, setup endpoints, and camera streaming (`camera.go`: USB via ffmpeg on Linux, or a network camera URL).
- `ui/src` — React 19 + TypeScript. `api.ts` is the HTTP client, `useMachine.ts` subscribes to the SSE state stream, `importers.ts` handles SVG/image/G-code file input, `Setup.tsx` is the wizard, `Workspace.tsx` the bed preview/job controls.

## Notes

- This drives a real 20 W laser; changes to streaming, stop/pause, bounds checks or power/feed generation in `grbl`/`gcode` are safety-relevant — verify against `-sim` and keep the bounds refusal intact.
- The deploy target installs to `/opt/burnbox` with the systemd unit in `deploy/burnbox.service`; redeploys preserve an existing `burnbox.json`.

## Workflow

- Every task is delivered as its own pull request.
- Every PR must bump the version in `VERSION` (semver, starting at `0.0.1`) and add a matching entry at the top of `CHANGELOG.md` describing the change.
