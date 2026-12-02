import type { Config, UIPrefs } from './api'

export const DEFAULT_PREFS: UIPrefs = {
  speedUnit: 'mm/min', gridContrast: 'medium', gridSpace: 10, gridSnap: 2, clickTolerance: 6, objectSnap: 8,
}

export const prefsOf = (c: Config): UIPrefs => ({ ...DEFAULT_PREFS, ...c.ui })

// The controller and the config always use mm/min; mm/s is display only.
export const speedToUnit = (v: number, u: UIPrefs['speedUnit']) => (u === 'mm/s' ? Math.round((v / 60) * 100) / 100 : v)
export const speedFromUnit = (v: number, u: UIPrefs['speedUnit']) => (u === 'mm/s' ? v * 60 : v)

// Distance to move `edges` so one of them lands on the nearest grid line
// (within gridTol mm) or object coordinate (within objTol mm). 0 if nothing is near.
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
