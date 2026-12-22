import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ConfigResponse, Job, MachineState, Point, Zone } from '../../lib/api'
import { machineToBed, prefsOf, snapDelta } from '../../lib/prefs'
import { bbox, hit as hitDoc, pathOf as docPath, shapeFromDrag, translate, type DocObject, type ShapeKind } from '../../lib/doc'
import { describe, gridSquares, hitTest, pathOf, type Hit } from '../../lib/inspect'
import type { Burn } from '../../lib/progress'
import type { Tool } from './ToolBar'
import { CameraUnderlay } from './CameraUnderlay'

export type BedView = { material: boolean; grid: boolean; camera: boolean; raw?: boolean }
type Px = { w: number; h: number }
type Cam = { s: number; tx: number; ty: number }

const PAD_R = 14, PAD_B = 58
const clampN = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

/**
 * Is square i of a test grid burned when `done` (0 to 1) of the program's lines have been sent? The server says where
 * in the program each square ends: squares differ a lot in size (engrave squares are most of the lines), so counting
 * squares would run far ahead of the laser.
 */
const burnt1 = (g: NonNullable<Job['grid']>, i: number, n: number, done: number) => done >= (g.progress?.[i] ?? (i + 1) / n) - 1e-9

type Props = {
  cfg: ConfigResponse; job: Job | null; preview: string | null; machine: MachineState
  /** The picked square of a test grid (index in `gridSquares` order), and what to call when one is clicked. */
  pickedCell?: number | null; onPickCell?: (index: number) => void
  locked: boolean; /** Placed and checked: the job can't be moved or scaled any more. */ frozen: boolean; tool: Tool; view: BedView; burn: Burn | null
  zone: Zone | null; onZone: (z: Zone | null) => void
  canResize: boolean
  /** The drawing being edited (shapes in bed mm), which the bed shows and edits itself instead of the job. */
  doc?: { objects: DocObject[]; selected: string | null; op: 'cut' | 'engrave' }
  onSelectObj?: (id: string | null) => void
  /** A shape was dragged out with a draw tool. */
  onDraw?: (o: DocObject) => void
  /** The selected shape was dropped (or nudged) by dx, dy mm. */
  onMoveObj?: (id: string, dx: number, dy: number) => void
  /** Bump to refit the whole bed into view. */
  fitKey: number
  onZoom: (pct: number) => void
  /** Move tool: send the laser head to a bed position. */
  onGoTo: (p: Point) => void
  cameraSrc: string | null
  /** Why the calibrated camera picture is not shown calibrated (null: it is, or the camera view is off). */
  camFallback?: string | null
  onCamFallback?: (reason: string | null) => void
  /** The job was dropped at a new place (commit = the drag ended). */
  onMove: (p: Point, commit: boolean) => void
  /** Scale the job by k about a bed point (a corner of its box). */
  onResize: (k: number, anchor: Point) => void
  onFile: (f: File) => void
}

export function Bed(props: Props) {
  const { cfg, job, preview, machine, pickedCell, onPickCell, locked, frozen, tool, view, burn, zone, onZone, canResize, doc, onSelectObj, onDraw, onMoveObj, fitKey, onZoom, onGoTo, cameraSrc, camFallback, onCamFallback, onMove, onResize, onFile } = props
  const W = cfg.bedWidth, H = cfg.bedHeight
  const prefs = prefsOf(cfg.config)
  const wrap = useRef<HTMLDivElement>(null)
  const [px, setPx] = useState<Px>({ w: 800, h: 500 })
  const [cam, setCam] = useState<Cam | null>(null)
  const [off, setOff] = useState<Point>(job?.offset ?? { x: 0, y: 0 })
  const [drag, setDrag] = useState<{ start: Point; from: Point } | null>(null)
  const [rs, setRs] = useState<{ anchor: Point; w0: number; h0: number; k: number } | null>(null)
  const [pan, setPan] = useState<{ x: number; y: number; tx: number; ty: number } | null>(null)
  const [space, setSpace] = useState(false)
  const [hover, setHover] = useState(false)
  const [zoneFrom, setZoneFrom] = useState<Point | null>(null)
  const [meas, setMeas] = useState<Point[]>([])
  const [cursor, setCursor] = useState<Point | null>(null)
  const [sketch, setSketch] = useState<{ kind: ShapeKind; a: Point; b: Point; square: boolean } | null>(null)
  const [objDrag, setObjDrag] = useState<{ id: string; start: Point; d: Point } | null>(null)
  const [picked, setPicked] = useState<{ hit: Hit; x: number; y: number } | null>(null)

  useLayoutEffect(() => {
    const el = wrap.current!
    const ro = new ResizeObserver(() => setPx({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    setPx({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])

  // Leave room for the tool bar: a column on the left, or a row on top on a phone.
  const phone = px.w <= 860
  const PAD_L = phone ? 30 : 92, PAD_T = phone ? 70 : 34
  const fit = useCallback((): Cam => {
    const s = Math.max(0.2, Math.min((px.w - PAD_L - PAD_R) / W, (px.h - PAD_T - PAD_B) / H))
    return { s, tx: PAD_L + (px.w - PAD_L - PAD_R - W * s) / 2, ty: PAD_T + (px.h - PAD_T - PAD_B - H * s) / 2 }
  }, [px, W, H, PAD_L, PAD_T])
  // Keep the whole bed in view until the user zooms or pans (cam set), or asks for "Fit bed".
  useEffect(() => { setCam(null) }, [fitKey, W, H])
  const c = cam ?? fit()
  const fitS = fit().s
  useEffect(() => { onZoom(Math.round((c.s / fitS) * 100)) }, [c.s, fitS, onZoom])

  useEffect(() => { if (!drag && !rs) setOff(job?.offset ?? { x: 0, y: 0 }) }, [job, drag, rs])
  useEffect(() => { if (tool !== 'measure') setMeas([]) }, [tool])
  useEffect(() => { setPicked(null) }, [tool, job])
  useEffect(() => { if (tool !== 'select') setObjDrag(null) }, [tool])

  // Space held = pan with the select tool too.
  useEffect(() => {
    const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement | null; return !!t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(t.tagName)) }
    const dn = (e: KeyboardEvent) => { if (e.code === 'Space' && !typing(e)) { e.preventDefault(); setSpace(true) } }
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') setSpace(false) }
    window.addEventListener('keydown', dn)
    window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', dn); window.removeEventListener('keyup', up) }
  }, [])

  // Wheel zooms around the pointer (needs a non-passive listener to stop page scroll).
  const camRef = useRef(c)
  camRef.current = c
  useEffect(() => {
    const el = wrap.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const mx = e.clientX - r.left, my = e.clientY - r.top
      const cur = camRef.current
      const s = clampN(cur.s * Math.exp(-e.deltaY * 0.0015), fitS * 0.5, fitS * 12)
      const k = s / cur.s
      setCam({ s, tx: mx - (mx - cur.tx) * k, ty: my - (my - cur.ty) * k })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [fitS])

  const toBed = (e: { clientX: number; clientY: number }): Point => {
    const r = wrap.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left - c.tx) / c.s, y: H - (e.clientY - r.top - c.ty) / c.s }
  }
  const sx = (x: number) => c.tx + x * c.s
  const sy = (y: number) => c.ty + (H - y) * c.s
  const inBed = (p: Point): Point => ({ x: clampN(p.x, 0, W), y: clampN(p.y, 0, H) })
  const b = job?.analysis.bounds
  const hasJob = !!job && !!b && !b.empty
  const gs = prefs.gridSpace
  const snapOn = view.grid

  // Keep everything the head travels to (overscan included) on the bed.
  const clamp = (p: Point): Point => {
    const e = job?.analysis.extent
    if (!e || e.empty) return p
    return { x: clampN(p.x, -e.minX, W - e.maxX), y: clampN(p.y, -e.minY, H - e.maxY) }
  }
  const mmPerPx = 1 / c.s
  const objTol = () => (snapOn && prefs.snapObjects ? prefs.objectSnap * mmPerPx : 0)
  const gridTol = snapOn && prefs.snapGrid ? Math.max(prefs.gridSnap, 0.5) : 0
  const targets = (withJob: boolean) => {
    const xs = [0, W], ys = [0, H]
    if (zone) { xs.push(zone.x, zone.x + zone.w); ys.push(zone.y, zone.y + zone.h) }
    if (withJob && b && !b.empty) { xs.push(b.minX + off.x, b.maxX + off.x); ys.push(b.minY + off.y, b.maxY + off.y) }
    return { xs, ys }
  }
  const snapJob = (o: Point): Point => {
    if (!b || b.empty) return o
    const t = targets(false)
    return {
      x: o.x + snapDelta([b.minX + o.x, b.maxX + o.x], gs, gridTol, t.xs, objTol()),
      y: o.y + snapDelta([b.minY + o.y, b.maxY + o.y], gs, gridTol, t.ys, objTol()),
    }
  }
  const snapPoint = (p: Point): Point => {
    const t = targets(true)
    return inBed({ x: p.x + snapDelta([p.x], gs, gridTol, t.xs, objTol()), y: p.y + snapDelta([p.y], gs, gridTol, t.ys, objTol()) })
  }
  const snapHalf = (o: Point): Point => ({ x: Math.round(o.x * 2) / 2, y: Math.round(o.y * 2) / 2 })

  // Arrow keys nudge the job: Ctrl, plain and Shift use the step sizes from Settings.
  const nudge = useRef<(e: KeyboardEvent) => void>(() => {})
  nudge.current = (e) => {
    const t = e.target as HTMLElement | null
    if (locked || frozen || tool !== 'select' || (!hasJob && !doc) || e.altKey || e.metaKey) return
    if (t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))) return
    const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, number[]>)[e.key]
    if (!dir) return
    e.preventDefault()
    const step = e.ctrlKey ? prefs.nudgeCtrl : e.shiftKey ? prefs.nudgeShift : prefs.nudgeArrow
    if (doc) {
      const o = doc.objects.find((x) => x.id === doc.selected)
      if (o) { const bb = bbox(o); onMoveObj?.(o.id, clampN(dir[0] * step, -bb.minX, W - bb.maxX), clampN(dir[1] * step, -bb.minY, H - bb.maxY)) }
      return
    }
    const next = clamp({ x: off.x + dir[0] * step, y: off.y + dir[1] * step })
    setOff(next)
    onMove(next, true)
  }
  useEffect(() => {
    const f = (e: KeyboardEvent) => nudge.current(e)
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [])

  // Largest scale that keeps the job's extent on the bed when scaled about `anchor`.
  const maxScale = (anchor: Point): number => {
    const e = job!.analysis.extent
    if (e.empty) return 50
    let k = 50
    const ex = [e.minX + off.x, e.maxX + off.x], ey = [e.minY + off.y, e.maxY + off.y]
    for (const x of ex) { const d = x - anchor.x; if (d > 1e-6) k = Math.min(k, (W - anchor.x) / d); else if (d < -1e-6) k = Math.min(k, (0 - anchor.x) / d) }
    for (const y of ey) { const d = y - anchor.y; if (d > 1e-6) k = Math.min(k, (H - anchor.y) / d); else if (d < -1e-6) k = Math.min(k, (0 - anchor.y) / d) }
    return k
  }

  const panning = tool === 'pan' || space
  const down = (e: React.PointerEvent) => {
    const el = wrap.current!
    if (e.button === 1 || (e.button === 0 && panning)) {
      el.setPointerCapture(e.pointerId)
      setPan({ x: e.clientX, y: e.clientY, tx: c.tx, ty: c.ty })
      return
    }
    if (e.button !== 0) return
    if (tool === 'measure') {
      const p = toBed(e)
      setMeas((m) => (m.length === 1 ? [m[0], p] : [p]))
      return
    }
    if (tool === 'move') { onGoTo(inBed(toBed(e))); return }
    if ((tool === 'rect' || tool === 'ellipse' || tool === 'line') && !locked && !frozen) {
      el.setPointerCapture(e.pointerId)
      const a = snapPoint(toBed(e))
      setSketch({ kind: tool, a, b: a, square: e.shiftKey })
      onSelectObj?.(null)
      return
    }
    if (doc && tool === 'select') {
      const id = hitDoc(doc.objects, toBed(e), Math.max(prefs.clickTolerance, 4) / c.s)
      onSelectObj?.(id)
      if (id && !locked && !frozen) { el.setPointerCapture(e.pointerId); setObjDrag({ id, start: toBed(e), d: { x: 0, y: 0 } }) }
      return
    }
    if (job?.grid && onPickCell && (tool === 'select' || tool === 'inspect')) {
      const cellHit = hitTest(job, toBed(e), 0)
      if (cellHit?.kind === 'cell') onPickCell(cellHit.index)
    }
    if (tool === 'inspect') {
      const r = wrap.current!.getBoundingClientRect()
      const hit = job ? hitTest(job, toBed(e), Math.max(prefs.clickTolerance, 4) / c.s) : null
      setPicked(hit ? { hit, x: e.clientX - r.left, y: e.clientY - r.top } : null)
      return
    }
    if (tool === 'zone' && !locked) {
      el.setPointerCapture(e.pointerId)
      setZoneFrom(snapPoint(toBed(e)))
      onZone(null)
      return
    }
    const t = e.target as Element
    const handle = t.getAttribute?.('data-corner')
    if (handle && hasJob && canResize && !locked && !frozen) {
      el.setPointerCapture(e.pointerId)
      const bw = b!.maxX - b!.minX, bh = b!.maxY - b!.minY
      const ax = handle.includes('l') ? b!.maxX + off.x : b!.minX + off.x
      const ay = handle.includes('b') ? b!.maxY + off.y : b!.minY + off.y
      setRs({ anchor: { x: ax, y: ay }, w0: bw, h0: bh, k: 1 })
      return
    }
    if (t.closest?.('.job') && tool === 'select' && !locked && !frozen) {
      el.setPointerCapture(e.pointerId)
      setDrag({ start: toBed(e), from: off })
    }
  }
  const move = (e: React.PointerEvent) => {
    const p = toBed(e)
    setCursor(p)
    if (pan) { setCam({ s: c.s, tx: pan.tx + e.clientX - pan.x, ty: pan.ty + e.clientY - pan.y }); return }
    if (sketch) { setSketch({ ...sketch, b: snapPoint(p), square: e.shiftKey }); return }
    if (objDrag && doc) {
      const o = doc.objects.find((x) => x.id === objDrag.id)
      if (o) {
        const bb = bbox(o), t = targets(false)
        let dx = p.x - objDrag.start.x, dy = p.y - objDrag.start.y
        dx += snapDelta([bb.minX + dx, bb.maxX + dx], gs, gridTol, t.xs, objTol())
        dy += snapDelta([bb.minY + dy, bb.maxY + dy], gs, gridTol, t.ys, objTol())
        setObjDrag({ ...objDrag, d: { x: clampN(dx, -bb.minX, W - bb.maxX), y: clampN(dy, -bb.minY, H - bb.maxY) } })
      }
      return
    }
    if (zoneFrom) {
      const q = snapPoint(p)
      onZone({ x: Math.min(zoneFrom.x, q.x), y: Math.min(zoneFrom.y, q.y), w: Math.abs(q.x - zoneFrom.x), h: Math.abs(q.y - zoneFrom.y) })
      return
    }
    if (rs) {
      const raw = Math.abs(p.x - rs.anchor.x) / rs.w0
      const k = clampN(raw, Math.max(0.02, 2 / rs.w0), Math.max(0.02, maxScale(rs.anchor)))
      setRs({ ...rs, k })
      return
    }
    if (drag) setOff(clamp(snapHalf(snapJob({ x: drag.from.x + p.x - drag.start.x, y: drag.from.y + p.y - drag.start.y }))))
  }
  const up = () => {
    if (pan) { setPan(null); return }
    if (sketch) { const o = shapeFromDrag(sketch.kind, sketch.a, sketch.b, doc?.op ?? 'cut', sketch.square); setSketch(null); if (o) onDraw?.(o); return }
    if (objDrag) { const od = objDrag; setObjDrag(null); if (od.d.x || od.d.y) onMoveObj?.(od.id, od.d.x, od.d.y); return }
    if (zoneFrom) { setZoneFrom(null); if (zone && (zone.w < 2 || zone.h < 2)) onZone(null); return }
    if (rs) { const r = rs; setRs(null); if (Math.abs(r.k - 1) > 0.002) onResize(r.k, r.anchor); return }
    if (drag) { const moved = off.x !== drag.from.x || off.y !== drag.from.y; setDrag(null); if (moved) onMove(off, true) }
  }

  // ---- drawing ----
  const k = rs?.k ?? 1
  const jobTf = rs ? `translate(${rs.anchor.x} ${H - rs.anchor.y}) scale(${k}) translate(${-rs.anchor.x} ${-(H - rs.anchor.y)})` : undefined
  const d = (pts: Point[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${(p.x + off.x).toFixed(2)},${(H - p.y - off.y).toFixed(2)}`).join('')
  const docD = (pts: Point[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)},${(H - p.y).toFixed(2)}`).join('')
  const plain = !view.material
  const mat = cfg.preset
  const dark = !!mat.dark
  const gridMinor = plain ? 'color-mix(in srgb, var(--ink) 7%, transparent)' : dark ? '#ffffff1a' : '#5a3f2230'
  const gridMajor = plain ? 'color-mix(in srgb, var(--ink) 18%, transparent)' : dark ? '#ffffff33' : '#5a3f2260'

  const grid = useMemo(() => {
    const out: React.ReactNode[] = []
    for (let i = 0; i * gs <= W + 1e-6; i++) out.push(<line key={'x' + i} x1={i * gs} y1={0} x2={i * gs} y2={H} stroke={i % 5 ? gridMinor : gridMajor} />)
    for (let i = 0; i * gs <= H + 1e-6; i++) out.push(<line key={'y' + i} x1={0} y1={H - i * gs} x2={W} y2={H - i * gs} stroke={i % 5 ? gridMinor : gridMajor} />)
    return out
  }, [W, H, gs, gridMinor, gridMajor])

  // rulers
  const ticks: React.ReactNode[] = []
  const minor = c.s >= 6 ? 1 : c.s >= 2 ? 5 : 10
  const major = c.s >= 6 ? 10 : 50
  for (let x = 0; x <= W; x += minor) {
    const big = x % major === 0
    ticks.push(<line key={'tx' + x} x1={sx(x)} x2={sx(x)} y1={PAD_T - (big ? 9 : 4)} y2={PAD_T - 1} className="ruler-tick" />)
    if (big) ticks.push(<text key={'lx' + x} x={sx(x)} y={PAD_T - 13} textAnchor="middle" className="ruler-label">{x}</text>)
  }
  for (let y = 0; y <= H; y += minor) {
    const big = y % major === 0
    ticks.push(<line key={'ty' + y} y1={sy(y)} y2={sy(y)} x1={c.tx - (big ? 9 : 4)} x2={c.tx - 1} className="ruler-tick" />)
    if (big) ticks.push(<text key={'ly' + y} y={sy(y) + 3} x={c.tx - 12} textAnchor="end" className="ruler-label">{y}</text>)
  }

  const head = machineToBed({ x: machine.wpos[0], y: machine.wpos[1] }, cfg.config.origin, W, H)
  const hot = machine.firing || machine.spindle > 0
  const paused = !!machine.program?.paused

  const burnt = plain ? 'var(--ink)' : 'var(--char)'
  const labelInk = plain ? 'var(--ink)' : dark ? '#efe6d6' : '#3b2a17' // the burned labels of a test grid, before they are burned
  const done = (n: number, f: number) => Math.floor(Math.min(1, Math.max(0, f)) * n + 1e-9)
  const layers = job?.design?.layers ?? []
  const raster = job?.design?.raster
  const selected = hasJob && !doc && tool === 'select' && !(locked && !burn)
  const editing = !!doc && !locked && !frozen && !burn // while editing the bed shows the drawing itself, so a drag or a new shape shows at once
  const sketchObj = sketch ? shapeFromDrag(sketch.kind, sketch.a, sketch.b, doc?.op ?? 'cut', sketch.square, 0) : null
  const jx = (b?.minX ?? 0) + off.x, jy = (b?.minY ?? 0) + off.y
  const jw = ((b?.maxX ?? 0) - (b?.minX ?? 0)) * k, jh = ((b?.maxY ?? 0) - (b?.minY ?? 0)) * k
  const jl = rs ? rs.anchor.x + (jx - rs.anchor.x) * k : jx
  const jb = rs ? rs.anchor.y + (jy - rs.anchor.y) * k : jy
  const cls = panning ? (pan ? 'grabbing' : 'grab') : tool === 'measure' || tool === 'rect' || tool === 'ellipse' || tool === 'line' || tool === 'zone' || tool === 'move' || tool === 'inspect' ? 'cross' : ''

  const cal = view.raw ? null : cfg.config.camera?.calibration // raw: the unadjusted picture, stretched to the bed
  const camStyle = (() => {
    const w = W * c.s, h = H * c.s
    const base = { left: c.tx, top: c.ty, width: w, height: h } as React.CSSProperties
    return base
  })()

  return (
    <div ref={wrap} className={`bed ${cls} ${hover ? 'drop' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setHover(true) }}
      onDragLeave={() => setHover(false)}
      onDrop={(e) => { e.preventDefault(); setHover(false); const f = e.dataTransfer.files[0]; if (f) onFile(f) }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onPointerLeave={() => setCursor(null)}>
      {view.camera && cameraSrc && (
        <div className={`cam-under ${prefs.cameraView === 'bw' ? 'bw' : ''}`} style={camStyle}>
          {cal ? (
            <CameraUnderlay src={cameraSrc} cal={cal} bedW={W} bedH={H} gray={prefs.cameraView === 'bw'} width={W * c.s} height={H * c.s} onFallback={onCamFallback} />
          ) : (
          <img src={cameraSrc} alt="" draggable={false}
            style={prefs.cameraRotate ? { position: 'absolute', width: H * c.s, height: W * c.s, left: '50%', top: '50%', transform: 'translate(-50%,-50%) rotate(90deg)' } : undefined} />
          )}
        </div>
      )}
      {view.camera && cal && camFallback && (
        <div className="cam-warn" role="alert">Calibration not applied: {camFallback}. This is the raw camera picture, so what you see is not where it is on the bed.</div>
      )}
      <svg width={px.w} height={px.h} role="img" aria-label="Laser bed">
        <defs>
          <pattern id="grain" width="140" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(-2)">
            <path d="M0 3 C35 0 70 6 140 3 M0 9 C40 12 90 6 140 10" stroke="#5a3f22" strokeOpacity=".09" fill="none" strokeWidth="0.8" />
          </pattern>
        </defs>
        <g transform={`translate(${c.tx} ${c.ty}) scale(${c.s})`}>
          {!(view.camera && cameraSrc) && <rect x={0} y={0} width={W} height={H} fill={plain ? 'var(--raised)' : mat.color || 'var(--plywood)'} />}
          {!(view.camera && cameraSrc) && !plain && mat.grain && <rect x={0} y={0} width={W} height={H} fill="url(#grain)" />}
          {view.grid && <g strokeWidth={1} className="grid">{grid}</g>}
          <rect x={0} y={0} width={W} height={H} fill="none" className="bed-edge" />

          {editing && (
            <g className="doc">
              {doc!.objects.map((o) => {
                const moved = objDrag?.id === o.id ? translate(o, objDrag.d.x, objDrag.d.y) : o
                const off = o.op === 'cut' ? job?.ops?.cut.off : job?.ops?.score.off
                return <path key={o.id} d={docD(docPath(moved))} className={`vec ${o.op}${off ? ' off' : ''}`} />
              })}
              {sketchObj && <path d={docD(docPath(sketchObj))} className={`vec ${sketchObj.op} sketch`} />}
            </g>
          )}
          {hasJob && !editing && (
            <g transform={jobTf}>
              <g className={`job ${locked || frozen || tool !== 'select' ? '' : 'movable'}`}>
                <rect className="hit" x={jx} y={H - jy - (b!.maxY - b!.minY)} width={b!.maxX - b!.minX} height={b!.maxY - b!.minY} />
                {raster && (preview ? (
                  <image href={preview} x={raster.x + off.x} y={H - off.y - raster.y - raster.height * raster.pixelSize}
                    width={raster.width * raster.pixelSize} height={raster.height * raster.pixelSize} preserveAspectRatio="none" style={{ imageRendering: 'pixelated' }} />
                ) : (
                  <rect className="raster-ph" x={jx} y={H - jy - (b!.maxY - b!.minY)} width={b!.maxX - b!.minX} height={b!.maxY - b!.minY} />
                ))}
                {raster && burn && (
                  <rect x={raster.x + off.x} y={H - off.y - raster.y - raster.height * raster.pixelSize}
                    width={raster.width * raster.pixelSize} height={raster.height * raster.pixelSize * Math.min(1, burn.image)} fill={burnt} opacity={0.45} />
                )}
                {layers.map((l) => {
                  const n = done(l.paths.length, burn ? (l.op === 'cut' ? burn.cut : burn.lines) : 0)
                  return l.paths.map((pa, i) => (
                    <path key={l.op + i} d={d(pa)} className={`vec ${l.op}${(l.op === 'cut' ? job!.ops?.cut.off : job!.ops?.score.off) ? ' off' : ''}`} style={burn && i < n ? { stroke: burnt } : undefined} />
                  ))
                })}
                {job!.grid && gridSquares(job!.grid).map((q, i, all) => {
                  const g = job!.grid!, c = q.cell
                  const x = off.x + q.x, y = off.y + q.y
                  const tone = q.mode === 'engrave' ? Math.min(1, (c.power / 100) * Math.sqrt(3000 / c.speed) * 0.9) : 0
                  return (
                    <rect key={'g' + i} x={x} y={H - y - g.cell} width={g.cell} height={g.cell} rx={0.6}
                      className={q.mode === 'cut' ? 'vec cut' : 'vec engrave'}
                      style={{ fill: q.mode === 'engrave' ? burnt : 'none', fillOpacity: burn && burnt1(g, i, all.length, burn.cut) ? 0.9 : 0.1 + tone * 0.5,
                        stroke: q.mode === 'cut' && burn && burnt1(g, i, all.length, burn.cut) ? burnt : undefined }} />
                  )
                })}
                {job!.grid?.labels?.map((pa, i) => (
                  <path key={'l' + i} d={d(pa)} className="vec" fill="none"
                    style={{ stroke: burn && burn.cut >= (job!.grid?.labelsDone ?? 0) && burn.cut > 0 ? burnt : labelInk, strokeWidth: 1.2, opacity: 0.9 }} />
                ))}
                {pickedCell != null && job!.grid && (() => {
                  const g = job!.grid, q = gridSquares(g)[pickedCell]
                  return q ? <rect className="pick" x={off.x + q.x} y={H - off.y - q.y - g.cell} width={g.cell} height={g.cell} /> : null
                })()}
                {picked && (() => {
                  const h = picked.hit
                  if (h.kind === 'cell' && job!.grid) {
                    const g = job!.grid, q = gridSquares(g)[h.index]
                    return q ? <rect className="pick" x={off.x + q.x} y={H - off.y - q.y - g.cell} width={g.cell} height={g.cell} /> : null
                  }
                  if (h.kind === 'raster') return <rect className="pick" x={jx} y={H - jy - (b!.maxY - b!.minY)} width={b!.maxX - b!.minX} height={b!.maxY - b!.minY} />
                  const pts = pathOf(job!, h)
                  return pts ? <path className="vec pick" d={d(pts)} /> : null
                })()}
                {!job!.grid && job!.analysis.cuts?.map((pa, i) => (
                  <path key={'c' + i} d={d(pa)} className="vec cut" style={burn && i < done(job!.analysis.cuts!.length, burn.cut) ? { stroke: burnt } : undefined} />
                ))}
              </g>
            </g>
          )}
        </g>

        {/* in screen space: selection, zone, measure, head */}
        {selected && (
          <g className="selection">
            <rect x={sx(jl)} y={sy(jb + jh)} width={jw * c.s} height={jh * c.s} className="sel-box" />
            {canResize && !locked && !frozen && (['tl', 'tr', 'bl', 'br'] as const).map((h) => {
              const hx = sx(h.includes('l') ? jl : jl + jw), hy = sy(h.includes('b') ? jb : jb + jh)
              return <rect key={h} data-corner={h} x={hx - 4} y={hy - 4} width={8} height={8} className="handle" />
            })}
            <g transform={`translate(${sx(jl + jw / 2)} ${sy(jb) + 16})`}>
              <rect x={-44} y={-10} width={88} height={20} rx={4} className="size-tag" />
              <text textAnchor="middle" y={4} className="size-text">{jw.toFixed(1)} × {jh.toFixed(1)}</text>
            </g>
          </g>
        )}
        {editing && doc!.selected && (() => {
          const o = doc!.objects.find((x) => x.id === doc!.selected)
          if (!o) return null
          const bb = bbox(objDrag?.id === o.id ? translate(o, objDrag.d.x, objDrag.d.y) : o)
          const w = bb.maxX - bb.minX, h = bb.maxY - bb.minY
          return (
            <g className="selection">
              <rect x={sx(bb.minX) - 3} y={sy(bb.maxY) - 3} width={w * c.s + 6} height={h * c.s + 6} className="sel-box" strokeDasharray="4 3" />
              <g transform={`translate(${sx(bb.minX + w / 2)} ${sy(bb.minY) + 18})`}>
                <rect x={-44} y={-10} width={88} height={20} rx={4} className="size-tag" />
                <text textAnchor="middle" y={4} className="size-text">{w.toFixed(1)} × {h.toFixed(1)}</text>
              </g>
            </g>
          )
        })()}
        {zone && <rect className="zone" x={sx(zone.x)} y={sy(zone.y + zone.h)} width={zone.w * c.s} height={zone.h * c.s} />}
        {tool === 'measure' && meas.length > 0 && (() => {
          const a = meas[0], z = meas[1] ?? cursor
          if (!z) return null
          const dist = Math.hypot(z.x - a.x, z.y - a.y)
          return (
            <g className="measure">
              <line x1={sx(a.x)} y1={sy(a.y)} x2={sx(z.x)} y2={sy(z.y)} />
              <circle cx={sx(a.x)} cy={sy(a.y)} r={3.5} /><circle cx={sx(z.x)} cy={sy(z.y)} r={3.5} />
              <g transform={`translate(${(sx(a.x) + sx(z.x)) / 2} ${(sy(a.y) + sy(z.y)) / 2 - 14})`}>
                <rect x={-34} y={-10} width={68} height={20} rx={4} className="size-tag" />
                <text textAnchor="middle" y={4} className="size-text">{dist.toFixed(1)} mm</text>
              </g>
            </g>
          )
        })()}
        {tool === 'move' && cursor && (
          <g className="goto" transform={`translate(${sx(clampN(cursor.x, 0, W))} ${sy(clampN(cursor.y, 0, H))})`}>
            <circle r={7} /><path d="M-12 0H-4M4 0H12M0 -12V-4M0 4V12" />
            <g transform="translate(0 -20)"><rect x={-66} y={-10} width={132} height={20} rx={4} className="size-tag" />
              <text textAnchor="middle" y={4} className="size-text">Go to {clampN(cursor.x, 0, W).toFixed(1)}, {clampN(cursor.y, 0, H).toFixed(1)}</text></g>
          </g>
        )}
        {machine.connected && (
          <g className={`head ${hot ? 'hot' : ''} ${paused ? 'paused' : ''}`} transform={`translate(${sx(head.x)} ${sy(head.y)})`}>
            <circle r={10} className="ring" />
            <path d="M-15 0H-6M6 0H15M0 -15V-6M0 6V15" className="cross" />
            <circle r={2.5} className="beam" />
          </g>
        )}
        <g className="rulers">{ticks}</g>
      </svg>
      {picked && job && (() => {
        const info = describe(job, picked.hit, prefs.speedUnit, cfg.preset)
        const left = Math.min(Math.max(picked.x + 44, 8), Math.max(8, px.w - 250)), top = Math.min(Math.max(picked.y - 10, 8), Math.max(8, px.h - 60 - info.rows.length * 22))
        return (
          <div className={`inspect-pop ${info.tone}`} style={{ left, top }} onPointerDown={(e) => e.stopPropagation()}>
            <div className="ip-head"><b>{info.title}</b><button type="button" aria-label="Close" onClick={() => setPicked(null)}>×</button></div>
            <dl>{info.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd className="mono">{v}</dd></div>)}</dl>
            {info.note && <p>{info.note}</p>}
          </div>
        )
      })()}
      {tool === 'inspect' && !picked && job && <div className="bed-empty">Click an object to see its settings</div>}
      {!job && !(doc && doc.objects.length) && tool !== 'rect' && tool !== 'ellipse' && tool !== 'line' && <div className="bed-empty">Drop an SVG, image or G-code file here</div>}
    </div>
  )
}
