import type { Config, Origin, Point, SpeedUnit, UIPrefs } from './api'

export const DEFAULT_PREFS: UIPrefs = {
  speedUnit: 'mm/min', lengthUnit: 'mm', gridContrast: 'medium', gridSpace: 10, gridSnap: 2, snapGrid: true, snapObjects: true,
  clickTolerance: 6, objectSnap: 8, nudgeCtrl: 1, nudgeArrow: 5, nudgeShift: 20, cameraView: 'color', cameraRotate: false,
}

export const prefsOf = (c: Config): UIPrefs => ({ ...DEFAULT_PREFS, ...c.ui })

// The controller and the config always use mm/min; the other units are display only.
const SPEED_PER_MM_MIN: Record<SpeedUnit, number> = { 'mm/min': 1, 'mm/s': 1 / 60, 'in/min': 1 / 25.4, 'in/s': 1 / 25.4 / 60 }
export const speedToUnit = (v: number, u: SpeedUnit) => (u === 'mm/min' ? v : Math.round(v * SPEED_PER_MM_MIN[u] * 1000) / 1000)
export const speedFromUnit = (v: number, u: SpeedUnit) => v / SPEED_PER_MM_MIN[u]
// Sensible input limits and step per unit (the stored range is 10 to 20000 mm/min).
export const speedInput = (u: SpeedUnit) => ({
  min: Math.round(speedToUnit(10, u) * 1000) / 1000 || 0.001,
  max: Math.round(speedToUnit(20000, u) * 100) / 100,
  step: { 'mm/min': 50, 'mm/s': 0.5, 'in/min': 1, 'in/s': 0.05 }[u],
})

// Lengths are stored in mm; the unit only changes how they are shown.
export const fmtLen = (mm: number, u: UIPrefs['lengthUnit'], digits = 1) =>
  u === 'in' ? `${(mm / 25.4).toFixed(digits + 1)} in` : `${mm.toFixed(digits)} mm`

// The app works with X0 Y0 at the front-left corner. The server converts to
// the machine's own origin corner, so positions it reports are converted back.
export function machineToBed(p: Point, origin: Origin | undefined, w: number, h: number): Point {
  const o = origin ?? 'front-left'
  return { x: o.endsWith('right') ? w - p.x : p.x, y: o.startsWith('back') ? h - p.y : p.y }
}

// Distance to move `edges` so one of them lands on the nearest grid line
// (within gridTol mm, 0 = off) or object coordinate (within objTol mm, 0 = off).
// 0 if nothing is near.
export function snapDelta(edges: number[], gridSpace: number, gridTol: number, objs: number[], objTol: number): number {
  let best = 0
  let bestD = Infinity
  const consider = (e: number, t: number, tol: number) => {
    const d = Math.abs(t - e)
    if (d <= tol && d < bestD) { best = t - e; bestD = d }
  }
  for (const e of edges) {
    for (const o of objs) consider(e, o, objTol) // objects first so they win ties
    if (gridTol > 0) consider(e, Math.round(e / gridSpace) * gridSpace, gridTol)
  }
  return best
}
