import type { Job, Op, Point, Preset } from './api'

export type Burn = { image: number; lines: number; cut: number }
type Phase = { id: 'image' | 'lines' | 'cut' | 'gcode'; label: string; sec: number; passes: number }

const len = (paths: Point[][]) => paths.reduce((a, pa) => a + pa.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pa[i - 1].x, p.y - pa[i - 1].y) : s), 0), 0)
const secs = (mm: number, op: Op) => (op.speed > 0 ? (mm / op.speed) * 60 * op.passes : 0)

/** The phases of a job in burn order, with rough time weights (engrave image, engrave lines, then cut). */
export function phasesOf(job: Job, preset: Preset): Phase[] {
  if (!job.design || !job.ops) return [{ id: 'gcode', label: job.grid ? 'Burning the test grid' : 'Running the G-code', sec: Math.max(1, job.analysis.estSeconds), passes: 1 }]
  const out: Phase[] = []
  const r = job.design.raster
  if (r && !job.ops.engrave.off) {
    const mm = r.height * (r.width * r.pixelSize + 2 * preset.overscan)
    out.push({ id: 'image', label: 'Engraving the image', sec: secs(mm, job.ops.engrave), passes: job.ops.engrave.passes })
  }
  for (const [id, label, op] of [['lines', 'Engraving lines', job.ops.score], ['cut', 'Cutting', job.ops.cut]] as const) {
    const paths = job.design.layers.filter((l) => l.op === (id === 'cut' ? 'cut' : 'engrave')).flatMap((l) => l.paths)
    if (paths.length && !op.off) out.push({ id, label, sec: secs(len(paths), op), passes: op.passes })
  }
  return out.length ? out : [{ id: 'gcode', label: 'Running', sec: 1, passes: 1 }]
}

export type BurnInfo = {
  burn: Burn
  /** What is happening now, e.g. "Cutting · pass 2 of 2". */
  step: string
  /** Segments for the two-part bar: engrave (image and lines) then cut. */
  segments: { value: number; tone: 'engrave' | 'laser'; grow: number }[]
}

/** Where a job is, given p (0 to 1 of the lines acknowledged by the controller). */
export function burnInfo(job: Job | null, preset: Preset, p: number): BurnInfo {
  const none: Burn = { image: 0, lines: 0, cut: 0 }
  if (!job) return { burn: none, step: 'Burning', segments: [{ value: p * 100, tone: 'laser', grow: 1 }] }
  const phases = phasesOf(job, preset)
  const total = phases.reduce((a, x) => a + x.sec, 0) || 1
  const burn: Burn = { ...none }
  let at = 0
  let step = phases[phases.length - 1].label
  let current = phases[0]
  const frac: Record<string, number> = {}
  for (const ph of phases) {
    const w = ph.sec / total
    const f = Math.min(1, Math.max(0, (p - at) / (w || 1)))
    frac[ph.id] = f
    if (p >= at && p < at + w + 1e-9 && f < 1) { current = ph; step = ph.label }
    // Engraving darkens the work after its first pass, a cut only counts when it is through (last pass).
    const passed = ph.id === 'cut' || ph.id === 'gcode' ? Math.max(0, f * ph.passes - (ph.passes - 1)) : Math.min(1, f * ph.passes)
    if (ph.id === 'image') burn.image = passed
    else if (ph.id === 'lines') burn.lines = passed
    else burn.cut = passed
    at += w
  }
  if (current.passes > 1) {
    const pass = Math.min(current.passes, Math.floor((frac[current.id] ?? 0) * current.passes) + 1)
    step += ` · pass ${pass} of ${current.passes}`
  }
  const eng = phases.filter((x) => x.id === 'image' || x.id === 'lines')
  const cut = phases.filter((x) => x.id === 'cut' || x.id === 'gcode')
  const share = (l: Phase[]) => l.reduce((a, x) => a + x.sec, 0) / total
  const done = (l: Phase[]) => (l.length ? (l.reduce((a, x) => a + x.sec * (frac[x.id] ?? 0), 0) / l.reduce((a, x) => a + x.sec, 0)) * 100 : 0)
  const segments: BurnInfo['segments'] = []
  if (eng.length) segments.push({ value: done(eng), tone: 'engrave', grow: share(eng) })
  if (cut.length) segments.push({ value: done(cut), tone: 'laser', grow: share(cut) })
  return { burn, step, segments }
}
