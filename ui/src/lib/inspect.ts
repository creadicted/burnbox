import type { Job, Point, Preset } from './api'
import { fmtTime } from './format'
import { speedToUnit } from './prefs'
import type { SpeedUnit } from './api'

/** Something on the bed the inspector can describe. */
export type Hit =
  | { kind: 'path'; op: 'cut' | 'engrave'; layer: number; index: number }
  | { kind: 'raster' }
  | { kind: 'cell'; index: number }
  | { kind: 'gcode'; index: number }

const segDist = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x, dy = b.y - a.y
  const l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}
const polyDist = (p: Point, pts: Point[]) => pts.reduce((m, q, i) => (i ? Math.min(m, segDist(p, pts[i - 1], q)) : m), Infinity)

export type GridSquare = { mode: 'engrave' | 'cut'; cell: { power: number; speed: number; passes: number }; x: number; y: number; row: number; col: number; /** Which grid of the board and which square of it: what the refine request needs. */ section: number; square: number }

/** Every square of a test grid, in burn order (engrave grids first), x and y the lower-left corner on the board. */
export function gridSquares(g: NonNullable<Job['grid']>): GridSquare[] {
  const out: GridSquare[] = []
  for (const mode of ['engrave', 'cut'] as const) {
    g.sections.forEach((s, section) => {
      if (s.mode !== mode) return
      s.cells.forEach((cell, i) => {
        const col = i % s.cols, row = Math.floor(i / s.cols)
        out.push({ mode, cell, row, col, section, square: i, x: s.x + col * (g.cell + g.gap), y: s.y + row * (g.cell + g.gap) })
      })
    })
  }
  return out
}

/** The path of a hit, in design coordinates. */
export function pathOf(job: Job, h: Hit): Point[] | null {
  if (h.kind === 'path') return job.design?.layers[h.layer]?.paths[h.index] ?? null
  if (h.kind === 'gcode') return job.analysis.cuts?.[h.index] ?? null
  return null
}

/** Find what is under `p` (bed mm). `tol` is the click tolerance in mm. */
export function hitTest(job: Job, p: Point, tol: number): Hit | null {
  const q = { x: p.x - job.offset.x, y: p.y - job.offset.y }
  if (job.grid) {
    const g = job.grid
    const sq = gridSquares(g)
    for (let i = 0; i < sq.length; i++) {
      const { x, y } = sq[i]
      if (q.x >= x && q.x <= x + g.cell && q.y >= y && q.y <= y + g.cell) return { kind: 'cell', index: i }
    }
    return null
  }
  let best: { h: Hit; d: number } | null = null
  job.design?.layers.forEach((l, li) => l.paths.forEach((pa, i) => {
    const d = polyDist(q, pa)
    if (d <= tol && (!best || d < best.d)) best = { h: { kind: 'path', op: l.op as 'cut' | 'engrave', layer: li, index: i }, d }
  }))
  job.analysis.cuts?.forEach((pa, i) => {
    const d = polyDist(q, pa)
    if (d <= tol && (!best || d < best.d)) best = { h: { kind: 'gcode', index: i }, d }
  })
  if (best) return (best as { h: Hit }).h
  const r = job.design?.raster
  if (r && q.x >= r.x && q.x <= r.x + r.width * r.pixelSize && q.y >= r.y && q.y <= r.y + r.height * r.pixelSize) return { kind: 'raster' }
  return null
}

export type Described = { title: string; tone: 'laser' | 'engrave' | 'image' | 'plain'; rows: [string, string][]; note?: string }

const len = (pts: Point[]) => pts.reduce((s, q, i) => (i ? s + Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y) : s), 0)
const n1 = (v: number) => String(Math.round(v * 10) / 10)

/** The settings and facts of one object, for the inspector popover. */
export function describe(job: Job, h: Hit, unit: SpeedUnit, preset: Preset): Described {
  const spd = (v: number) => `${speedToUnit(v, unit)} ${unit}`
  if (h.kind === 'cell' && job.grid) {
    const g = job.grid, q = gridSquares(g)[h.index], c = q.cell
    return { title: `Test square ${h.index + 1}`, tone: q.mode === 'cut' ? 'laser' : 'engrave', rows: [
      ['Mode', q.mode === 'cut' ? 'Cut' : 'Engrave'], ['Power', `${c.power} %`], ['Speed', spd(c.speed)], ['Passes', `${c.passes}×`],
      ['Row, column', `${q.row + 1}, ${q.col + 1}`], ['Size', `${g.cell} × ${g.cell} mm`],
    ] }
  }
  if (h.kind === 'raster' && job.design?.raster) {
    const r = job.design.raster, o = job.ops?.engrave
    const rows: [string, string][] = [['Operation', 'Engrave image']]
    if (o) rows.push(['Power', o.off ? 'off for this material' : `${o.power} %`], ['Speed', spd(o.speed)], ['Passes', `${o.passes}×`])
    rows.push(['Size', `${n1(r.width * r.pixelSize)} × ${n1(r.height * r.pixelSize)} mm`], ['Line interval', `${Math.round(r.pixelSize * 1000) / 1000} mm`],
      ['Pixels', `${r.width} × ${r.height}`], ['Overscan', `${preset.overscan} mm`])
    return { title: 'Image', tone: 'image', rows }
  }
  const pts = pathOf(job, h)
  if (!pts) return { title: 'Object', tone: 'plain', rows: [] }
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y)
  const w = Math.max(...xs) - Math.min(...xs), hh = Math.max(...ys) - Math.min(...ys)
  const closed = pts.length > 2 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) < 0.01
  const L = len(pts)
  const geo: [string, string][] = [['Length', `${n1(L)} mm`], ['Size', `${n1(w)} × ${n1(hh)} mm`], ['Shape', closed ? 'closed' : 'open'], ['Points', String(pts.length)]]
  if (h.kind === 'gcode') {
    return { title: `G-code path ${h.index + 1}`, tone: 'laser', rows: geo, note: 'G-code keeps the settings written in the file.' }
  }
  if (h.kind !== 'path') return { title: 'Object', tone: 'plain', rows: geo }
  const cut = h.op === 'cut'
  const o = cut ? job.ops?.cut : job.ops?.score
  const layer = job.design!.layers[h.layer]
  const rows: [string, string][] = [['Operation', cut ? 'Cut' : 'Engrave lines']]
  if (o) rows.push(['Power', o.off ? 'off for this material' : `${o.power} %`], ['Speed', spd(o.speed)], ['Passes', `${o.passes}×`])
  rows.push(...geo, ['Burn order', `${h.index + 1} of ${layer.paths.length}`])
  if (o && !o.off) rows.push(['Time', fmtTime((L / o.speed) * 60 * o.passes)])
  return { title: cut ? 'Cut path' : 'Engrave line', tone: cut ? 'laser' : 'engrave', rows,
    note: o?.off ? 'This operation is switched off for the material, so the path is skipped.' : 'Values come from the material and this job\'s edits.' }
}
