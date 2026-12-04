// Which way round is the mat? A camera can see the bed mirrored or turned, and a fit with the dots labelled the wrong way
// round is just as consistent as the right one, so only the laser can tell: it is where the controller says it is.
import { bedToCam, camToBed, fitCamera, matPoint, type CameraCalibration, type MatGrid, type Pt } from './calibration.ts'

export type PlacedDot = { i: number; j: number; cam: Pt }
export type Flip = { fx: boolean; fy: boolean; label: string }

export const FLIPS: Flip[] = [
  { fx: false, fy: false, label: 'as picked' },
  { fx: false, fy: true, label: 'rows flipped (front and back swapped)' },
  { fx: true, fy: false, label: 'columns flipped (left and right swapped)' },
  { fx: true, fy: true, label: 'turned 180°' },
]

/** The same picked dots, numbered the other way round. */
export function relabel(dots: PlacedDot[], g: MatGrid, f: { fx: boolean; fy: boolean }): PlacedDot[] {
  return dots.map((p) => ({ ...p, i: f.fx ? g.cols - 1 - p.i : p.i, j: f.fy ? g.rows - 1 - p.j : p.j }))
}

export type OrientationResult = { flip: Flip; distPx: number; distMm: number; rms: number }

/**
 * For each way of numbering the dots, fit the calibration and see where it puts the laser head. `head` is where the head
 * really is in the camera picture (px), `headBed` where the controller says it is (bed mm).
 */
export function checkOrientation(dots: PlacedDot[], g: MatGrid, size: [number, number], headBed: Pt, head: Pt): OrientationResult[] {
  return FLIPS.map((flip) => {
    const f = fitCamera(relabel(dots, g, flip).map((p) => ({ cam: p.cam, bed: matPoint(g, p.i, p.j) })), size)
    if (!f) return { flip, distPx: Infinity, distMm: Infinity, rms: Infinity }
    const at = bedToCam(f, headBed)
    const distPx = Math.hypot(at.x - head.x, at.y - head.y)
    // distance on the bed: where the clicked pixel lands on the bed against where the head is
    const onBed = camToBed(f, head)
    return { flip, distPx, distMm: Math.hypot(onBed.x - headBed.x, onBed.y - headBed.y), rms: f.rms }
  })
}

/** The numbering to suggest: the best one if it is clearly better than the current one. */
export function suggestOrientation(results: OrientationResult[]): { best: OrientationResult; current: OrientationResult; change: boolean } {
  const current = results[0]
  const best = results.reduce((a, b) => (b.distMm < a.distMm ? b : a))
  return { best, current, change: best !== current && best.distMm < current.distMm * 0.5 }
}

type TableInput = {
  name: string; source: string; size: [number, number]; grid: MatGrid; dotMm: number
  fit: CameraCalibration | null; dots: PlacedDot[]; laser?: { x: number; y: number; homed: boolean }
}

/** The dots and the fit as plain text, to paste into a bug report. */
export function calibrationTable(t: TableInput): string {
  const { grid: g, fit } = t
  const lines = [
    `Burnbox camera calibration: ${t.name}`,
    `camera: ${t.source || '-'}   frame: ${t.size[0]} x ${t.size[1]} px`,
    `mat: ${g.cols} x ${g.rows} dots, spacing ${g.pitch} mm, dot ${t.dotMm} mm, lower-left dot at X ${g.originX} Y ${g.originY} mm`,
  ]
  if (fit) lines.push(`fit: rms ${fit.rms.toFixed(3)} mm, k1 ${fit.k1.toFixed(5)}, k2 ${fit.k2.toFixed(5)}`, `H: ${fit.H.map((v) => +v.toPrecision(7)).join(', ')}`)
  if (t.laser) lines.push(`laser (bed): X ${t.laser.x.toFixed(2)} Y ${t.laser.y.toFixed(2)}, ${t.laser.homed ? 'homed' : 'not homed'}${fit ? `, appears at px ${bedToCam(fit, t.laser).x.toFixed(1)}, ${bedToCam(fit, t.laser).y.toFixed(1)}` : ''}`)
  lines.push(`dots: ${t.dots.length}`, 'column,row,X_mm,Y_mm,px_x,px_y,error_mm')
  for (const p of [...t.dots].sort((a, b) => a.j - b.j || a.i - b.i)) {
    const b = matPoint(g, p.i, p.j)
    const e = fit ? camToBed(fit, p.cam) : null
    lines.push([p.i + 1, p.j + 1, b.x, b.y, p.cam.x.toFixed(1), p.cam.y.toFixed(1), e ? Math.hypot(e.x - b.x, e.y - b.y).toFixed(2) : ''].join(','))
  }
  return lines.join('\n')
}

/** Copy to the clipboard; the async API needs https, so fall back to a hidden textarea (the Pi is usually on plain http). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true }
  } catch { /* fall through */ }
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.cssText = 'position:fixed;left:-9999px;top:0'
  document.body.appendChild(ta)
  ta.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch { ok = false }
  document.body.removeChild(ta)
  return ok
}
