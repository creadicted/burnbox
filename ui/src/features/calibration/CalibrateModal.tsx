import { reconnectLaser } from '../../lib/reconnect'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api, type CalibrationProfile, type ConfigResponse, type MachineState } from '../../lib/api'
import { bedToCam, camToBed, DEFAULT_GRID, fitCamera, matPoint, rescaleDots, type CameraCalibration, type MatGrid, type Pair, type Pt } from '../../lib/calibration'
import { autoMatch, toGray } from '../../lib/dots'
import { calibrationTable, checkOrientation, copyText, FLIPS, relabel, suggestOrientation, type Flip } from '../../lib/orientation'
import { Button, IconOctagon, IconX, Input, NumField } from '../../components'
import { LaserMove } from '../workspace/LaserMove'
import type { Laser } from '../workspace/useLaser'
import '../guide/guide.css'
import './calibrate.css'

type Placed = { i: number; j: number; cam: Pt }
type Tab = 'mat' | 'dots' | 'laser'
const MAX_ZOOM = 12

/** Mat points to click, in order: the four corners first (a plain perspective fix), then points that pin down the lens curvature. */
const queue = (g: MatGrid): [number, number][] => {
  const a = g.cols - 1, b = g.rows - 1
  const mx = Math.round(a / 2), my = Math.round(b / 2)
  const qx = Math.round(a / 4), qy = Math.round(b / 4)
  return [[0, 0], [a, 0], [a, b], [0, b], [mx, 0], [mx, b], [0, my], [a, my], [mx, my], [qx, qy], [a - qx, qy], [a - qx, b - qy], [qx, b - qy]]
}

const where = (g: MatGrid, i: number, j: number) => {
  const p = matPoint(g, i, j)
  const side = [j === 0 ? 'front' : j === g.rows - 1 ? 'back' : '', i === 0 ? 'left' : i === g.cols - 1 ? 'right' : ''].filter(Boolean).join('-')
  return `X ${p.x} mm, Y ${p.y} mm (column ${i + 1}, row ${j + 1}${side ? ', ' + side : ''})`
}
const round1 = (n: number) => Math.round(n * 10) / 10

type Props = {
  cfg: ConfigResponse; machine: MachineState; laser: Laser
  act: (f: () => Promise<unknown>) => void
  /** Something moves or burns: the head is jogging, homing, running a job or firing. */
  moving: boolean
  onStop: () => void
  onClose: () => void
  onSaved: (c: ConfigResponse) => void
  onNotify: (msg: string, error?: boolean) => void
}

/**
 * Calibrate the camera against the printed mat: click its corner dots in a snapshot, let Burnbox find the rest,
 * and save the fit (with the mat and the dots, so it can be opened and edited again) in the configuration.
 */
export function CalibrateModal({ cfg, machine, laser, act, moving, onStop, onClose, onSaved, onNotify }: Props) {
  const cam = cfg.config.camera ?? {}
  const profiles = cam.calibrations ?? []
  const activeId = cam.activeCalibration ?? ''
  const src0 = cam.device ? '/api/camera/snapshot' : cam.url
  const [stamp, setStamp] = useState(() => Date.now())
  const [size, setSize] = useState<[number, number] | null>(null)
  const [failed, setFailed] = useState(false)
  const [cors, setCors] = useState(true) // read pixels for auto-detection; some network cameras only load without it
  // Which profile is being edited (null: a new one that is not saved yet). Starts with the one in use.
  const first = profiles.find((p) => p.id === activeId) ?? profiles[0]
  const [editId, setEditId] = useState<string | null>(first?.id ?? null)
  const prof = profiles.find((p) => p.id === editId)
  const saved = prof?.calibration
  const defaultGrid = (): MatGrid => ({
    // The mat's dots span 290 x 190 mm; by default assume it is centred on the bed.
    ...DEFAULT_GRID, originX: Math.max(0, round1((cfg.bedWidth - (DEFAULT_GRID.cols - 1) * DEFAULT_GRID.pitch) / 2)), originY: Math.max(0, round1((cfg.bedHeight - (DEFAULT_GRID.rows - 1) * DEFAULT_GRID.pitch) / 2)),
  })
  const gridOf = (c?: CameraCalibration): MatGrid => c?.grid ? { cols: c.grid.cols, rows: c.grid.rows, pitch: c.grid.pitch, originX: c.grid.originX, originY: c.grid.originY } : defaultGrid()
  const [name, setName] = useState(first?.name ?? `Calibration ${profiles.length + 1}`)
  const [grid, setGrid] = useState<MatGrid>(() => gridOf(first?.calibration))
  const [dotMm, setDotMm] = useState(first?.calibration.grid?.dot ?? 6.15)
  const [placed, setPlaced] = useState<Placed[]>(() => first?.calibration.points?.map((p) => ({ i: p.i, j: p.j, cam: { x: p.x, y: p.y } })) ?? [])
  // The picture size the picked dots' pixel positions belong to; when the camera sends another size they are scaled or dropped.
  const [dotsSize, setDotsSize] = useState<[number, number] | null>(first?.calibration.size ?? null)
  const snapPos = useRef<Pt | null>(null) // where the laser was when the snapshot arrived
  const [tab, setTab] = useState<Tab>(first?.calibration.points?.length ? 'dots' : 'mat') // the form first; the list of dots once they are placed
  const [sel, setSel] = useState<number | null>(null)
  const [auto, setAuto] = useState('')
  const [locating, setLocating] = useState(false) // the next click in the picture marks where the laser head is
  const [orient, setOrient] = useState<{ msg: string; flip?: Flip } | null>(null)
  const [saving, setSaving] = useState(false)
  const [zoom, setZoom] = useState(1)
  const zoomRef = useRef(1)
  const space = useRef(false)
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [panning, setPanning] = useState(false)
  const pan = useRef<{ x: number; y: number; sl: number; st: number; moved: boolean; button: number } | null>(null)
  const panned = useRef(false)
  const [panel, setPanel] = useState(true)
  const [moveMsg, setMoveMsg] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const [error, setError] = useState('')
  const img = useRef<HTMLImageElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<number | null>(null)

  const order = useMemo(() => queue(grid), [grid])
  const next = order.find(([i, j]) => !placed.some((p) => p.i === i && p.j === j))
  const fsize = size ?? saved?.size ?? null
  const fit = useMemo(() => {
    if (!fsize) return null
    const pairs: Pair[] = placed.map((p) => ({ cam: p.cam, bed: matPoint(grid, p.i, p.j) }))
    return fitCamera(pairs, fsize)
  }, [placed, grid, fsize])

  // Unsaved changes: compare what is on screen with what was saved.
  const sig = (g: MatGrid, dot: number, pts: { i: number; j: number; x: number; y: number }[]) =>
    JSON.stringify([g.cols, g.rows, g.pitch, g.originX, g.originY, dot, pts.map((p) => [p.i, p.j, p.x, p.y])])
  const now = sig(grid, dotMm, placed.map((p) => ({ i: p.i, j: p.j, x: p.cam.x, y: p.cam.y })))
  const was = saved?.grid && saved.points ? sig(saved.grid, saved.grid.dot, saved.points) : null
  const dotsDirty = placed.length > 0 && now !== was
  const nameDirty = !!prof && name.trim() !== prof.name
  const dirty = dotsDirty || nameDirty

  const close = () => { if (!dirty || window.confirm('Discard the calibration changes?')) onClose() }

  const persist = async (list: CalibrationProfile[], active: string, message: string) => {
    setSaving(true); setError('')
    try {
      onSaved(await api.saveSetup({ ...cfg.config, camera: { ...cfg.config.camera, calibrations: list, activeCalibration: active, calibration: null } }))
      onNotify(message)
      return true
    } catch (e) { setError((e as Error).message); return false } finally { setSaving(false) }
  }
  const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

  /** Rename the profile being edited; the calibration itself (and so the need for dots) is untouched. */
  const rename = async () => {
    const nm = name.trim()
    if (!prof || !nm) return
    if (await persist(profiles.map((p) => (p.id === prof.id ? { ...p, name: nm } : p)), activeId, `Renamed to “${nm}”`)) setName(nm)
  }

  /** Save the dots on screen: into the profile being edited, or as a new profile (which then becomes the one in use). */
  const save = async (asNew: boolean) => {
    if (!asNew && prof && !dotsDirty) return rename()
    if (!fit) return
    const calibration: CameraCalibration = { ...fit, grid: { ...grid, dot: dotMm }, points: placed.map((p) => ({ i: p.i, j: p.j, x: p.cam.x, y: p.cam.y })) }
    const nm = name.trim() || `Calibration ${profiles.length + 1}`
    const stamp = new Date().toISOString()
    const source = cam.device || cam.url || ''
    let list: CalibrationProfile[], id = editId, active = activeId
    if (asNew || !prof) {
      id = newId()
      list = [...profiles, { id, name: asNew && prof && nm === prof.name ? `${nm} copy` : nm, source, saved: stamp, calibration }]
      active = id
    } else {
      list = profiles.map((p) => (p.id === id ? { ...p, name: nm, source, saved: stamp, calibration } : p))
    }
    if (await persist(list, active, `Calibration “${list.find((p) => p.id === id)!.name}” saved`)) {
      setEditId(id)
      setName(list.find((p) => p.id === id)!.name)
    }
  }

  /** Carry picked dots over to a picture of another size: scaled if it has the same shape, dropped if not. */
  const reconcile = (list: Placed[], from: [number, number] | null, to: [number, number] | null): { list: Placed[]; note: string } => {
    if (!list.length || !from || !to || (from[0] === to[0] && from[1] === to[1])) return { list, note: '' }
    const r = rescaleDots(list.map((p) => ({ x: p.cam.x, y: p.cam.y })), from, to)
    if (!r) return { list: [], note: `The camera now sends ${to[0]} × ${to[1]}, a different shape from the ${from[0]} × ${from[1]} this profile was made with, so its dots were not loaded. Start the dots again.` }
    return { list: list.map((p, k) => ({ ...p, cam: { x: r[k].x, y: r[k].y } })), note: `The camera now sends ${to[0]} × ${to[1]} instead of ${from[0]} × ${from[1]}: the dots were scaled to fit. Check them, then save.` }
  }

  /** Load a profile (or an empty new one) into the editor. */
  const load = (p?: CalibrationProfile) => {
    setEditId(p?.id ?? null)
    setName(p?.name ?? `Calibration ${profiles.length + 1}`)
    setGrid(gridOf(p?.calibration)); setDotMm(p?.calibration.grid?.dot ?? 6.15)
    const r = reconcile(p?.calibration.points?.map((q) => ({ i: q.i, j: q.j, cam: { x: q.x, y: q.y } })) ?? [], p?.calibration.size ?? null, size)
    setPlaced(r.list); setDotsSize(size ?? p?.calibration.size ?? null)
    setSel(null); setAuto(r.note); setError(''); setTab(r.list.length ? 'dots' : 'mat')
  }
  const pickProfile = (id: string) => {
    if (dirty && !window.confirm('Discard the changes to this calibration?')) return
    load(id === '__new' ? undefined : profiles.find((p) => p.id === id))
  }
  const useProfile = () => {
    if (!prof) return
    const a = prof.calibration.size
    if (size && Math.abs(a[0] / a[1] - size[0] / size[1]) > (a[0] / a[1]) * 0.01
      && !window.confirm(`This profile was made for a ${a[0]} × ${a[1]} picture and the camera now sends ${size[0]} × ${size[1]}. Using it would misplace the picture. Use it anyway?`)) return
    void persist(profiles, prof.id, `Using calibration “${prof.name}”`)
  }
  const deleteProfile = async () => {
    if (!prof || !window.confirm(`Delete the calibration “${prof.name}”?`)) return
    const list = profiles.filter((p) => p.id !== prof.id)
    if (await persist(list, activeId === prof.id ? '' : activeId, `Deleted “${prof.name}”`)) load(list.find((p) => p.id === activeId) ?? list[0])
  }

  const toImage = (e: { clientX: number; clientY: number }): Pt => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
    return { x: p.x, y: p.y }
  }

  /** Number the picked dots the other way round (the dots stay where they are; only which mat dot each one is changes). */
  const flipDots = (f: { fx: boolean; fy: boolean }) => { setPlaced(relabel(placed, grid, f)); setSel(null); setOrient(null) }

  /** The user clicked where the laser head really is: find the numbering of the dots that puts it there. */
  const locate = (at: Pt) => {
    setLocating(false)
    if (!size || !fit || placed.length < 4) return
    if (!actOk) { setOrient({ msg: 'The laser is not standing still (or not homed). Wait until it stops, then check again.' }); return }
    if (snapPos.current && Math.hypot(snapPos.current.x - laser.pos.x, snapPos.current.y - laser.pos.y) > 0.3) {
      setOrient({ msg: 'The head moved after this snapshot was taken. Press New snapshot, then check again.' }); return
    }
    const results = checkOrientation(placed, grid, size, laser.pos, at)
    const { best, current, change } = suggestOrientation(results)
    const mm = (n: number) => `${n.toFixed(0)} mm`
    if (change) setOrient({ msg: `The calibration puts the laser ${mm(current.distMm)} from where you clicked. With the dots numbered as “${best.flip.label}” it is only ${mm(best.distMm)} off.`, flip: best.flip })
    else if (current.distMm < grid.pitch * 3) setOrient({ msg: `The laser is where the calibration expects it (${mm(current.distMm)} off). The orientation is right.` })
    else setOrient({ msg: `The calibration puts the laser ${mm(current.distMm)} from where you clicked and no flip makes it match. Check the position of the mat (Mat setup) and that you clicked the laser head.` })
  }

  const copyTable = async () => {
    const text = calibrationTable({ name, source: cam.device || cam.url || '', size: size ?? fsize ?? [0, 0], grid, dotMm, fit, dots: placed, laser: { x: laser.pos.x, y: laser.pos.y, homed: posOk } })
    setAuto((await copyText(text)) ? `Copied the table (${placed.length} dots) to the clipboard.` : 'The browser would not copy. Select the list and copy it by hand.')
  }

  const click = (e: React.MouseEvent) => {
    if (!size || drag.current !== null || panned.current || space.current) return
    const at = toImage(e)
    if (locating) { locate(at); return }
    if (next) { setPlaced([...placed, { i: next[0], j: next[1], cam: at }]); setSel(placed.length); setTab('dots'); return }
    // All guided points done: snap the click to the nearest predicted mat dot that is still free.
    if (!fit) return
    let best: Placed | null = null, bd = Infinity
    for (let i = 0; i < grid.cols; i++) for (let j = 0; j < grid.rows; j++) {
      if (placed.some((p) => p.i === i && p.j === j)) continue
      const c = bedToCam(fit, matPoint(grid, i, j))
      const d = Math.hypot(c.x - at.x, c.y - at.y)
      if (d < bd) { bd = d; best = { i, j, cam: at } }
    }
    if (best && bd < Math.max(size[0], size[1]) * 0.05) { setPlaced([...placed, best]); setSel(placed.length) }
  }

  const findAll = () => {
    const im = img.current
    if (!im || !size || !fit) return
    try {
      const cv = document.createElement('canvas')
      cv.width = size[0]; cv.height = size[1]
      const cx = cv.getContext('2d', { willReadFrequently: true })!
      cx.drawImage(im, 0, 0, size[0], size[1])
      const px = cx.getImageData(0, 0, size[0], size[1])
      const res = autoMatch(toGray(px.data, size[0], size[1]), grid, dotMm, fit)
      if (!res || res.matches.length < 20) { setAuto('Could not find the dots. Check the dot width and the mat position, or place more points by hand.'); return }
      setPlaced([...res.matches].sort((a, b) => a.j - b.j || a.i - b.i)); setSel(null); setTab('dots')
      setAuto(`Found ${res.matches.length} of ${grid.cols * grid.rows} dots.`)
    } catch {
      setAuto('The browser will not let this page read that camera picture (a network camera on another address). Place the points by hand.')
    }
  }

  const onImage = (w: number, h: number) => {
    const to: [number, number] = [w, h]
    const r = reconcile(placed, dotsSize, to)
    if (r.list !== placed) setPlaced(r.list)
    if (r.note) setAuto(r.note)
    setDotsSize(to)
    setSize(to)
    snapPos.current = { x: laser.pos.x, y: laser.pos.y }
  }

  // The gantry and its cable chain can hide part of the mat: after the head has moved, take a fresh snapshot.
  const status = machine.status
  const prev = useRef(status)
  useEffect(() => {
    if (/^(Jog|Run|Home)/.test(prev.current) && status === 'Idle') { setFailed(false); setStamp(Date.now()) }
    if (status !== 'Idle') setLocating(false) // the head is moving: a check armed before would compare against a stale picture
    prev.current = status
  }, [status])

  const canMove = laser.canMove
  const needHome = laser.needHome // homing is on and has not run: the position the controller reports means nothing yet
  const posOk = machine.connected && !needHome // the position is known: the crosshair and the table can use it
  const actOk = posOk && machine.status === 'Idle' // and the head is standing still: safe to set the mat position from it
  const [reconnecting, setReconnecting] = useState(false)
  const reconnect = async () => {
    setMoveMsg(''); setReconnecting(true)
    try { await reconnectLaser(cfg.config.serialPort, cfg.config.baud || 115200) } catch (e) { setMoveMsg((e as Error).message) } finally { setReconnecting(false) }
  }
  const home = async () => { setMoveMsg(''); try { await api.home() } catch (e) { setMoveMsg((e as Error).message) } }
  // The laser is the ground truth: put a dot under the head, say which dot it is, and the mat position follows.
  const anchorTo = (i: number, j: number) => actOk && setGrid({ ...grid, originX: round1(laser.pos.x - i * grid.pitch), originY: round1(laser.pos.y - j * grid.pitch) })
  const goToDot = async (i: number, j: number) => {
    setMoveMsg('')
    const t = matPoint(grid, i, j)
    try { await api.jog({ x: t.x, y: t.y, feed: laser.s.feed }) } catch (e) { setMoveMsg((e as Error).message) }
  }
  const park = async (y: number) => {
    setMoveMsg('')
    try { await api.jog({ x: laser.pos.x, y, feed: laser.s.feed }) } catch (e) { setMoveMsg((e as Error).message) }
  }

  // The size and spacing of the mat change what the dots mean, so they start over; moving the mat keeps the dots and refits.
  const field = (key: keyof MatGrid, label: string, unit?: string, step = 1, int = false, keep = false) => (
    <NumField label={label} unit={unit} aria-label={label} step={step} value={grid[key]}
      onChange={(e) => {
        const v = Number(e.target.value)
        if (!Number.isFinite(v)) return
        setGrid({ ...grid, [key]: int ? Math.max(2, Math.round(v)) : v })
        if (!keep) { setPlaced([]); setSel(null) }
      }} />
  )

  const grab = (idx: number, e: React.PointerEvent) => {
    e.stopPropagation()
    drag.current = idx
    ;(e.target as Element).setPointerCapture(e.pointerId)
  }
  const move = (e: React.PointerEvent) => {
    if (drag.current === null) return
    const at = toImage(e), k = drag.current
    setPlaced((ps) => ps.map((p, n) => (n === k ? { ...p, cam: at } : p)))
  }
  const drop = () => { setTimeout(() => { drag.current = null }, 0) }
  const errOf = (p: Placed) => {
    if (!fit) return null
    const b = camToBed(fit, p.cam), t = matPoint(grid, p.i, p.j)
    return Math.hypot(b.x - t.x, b.y - t.y)
  }
  const removeDot = (k: number) => { setPlaced(placed.filter((_, n) => n !== k)); setSel(null) }

  const lo = matPoint(grid, 0, 0), hi = matPoint(grid, grid.cols - 1, grid.rows - 1)
  const outside = lo.x < 0 || lo.y < 0 || hi.x > cfg.bedWidth || hi.y > cfg.bedHeight
  const r = (size ? Math.max(4, Math.max(...size) / 160) : 6) / Math.sqrt(zoom)

  // Esc closes (asking first if there are unsaved changes).
  const closeRef = useRef(close)
  const stopRef = useRef({ moving, onStop })
  useEffect(() => { closeRef.current = close; stopRef.current = { moving, onStop } })
  useEffect(() => {
    // Esc stops motion first, like everywhere else in the app; only when nothing moves does it close the view.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      if (stopRef.current.moving) stopRef.current.onStop()
      else closeRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // Zoom and pan. The mouse wheel (or a pinch) zooms around the pointer, the buttons and + / - / 0 around the middle;
  // right-drag, middle-drag or Space + drag moves the picture (plain left-drag stays free for placing and moving dots).
  const zoomAt = (target: number, px?: number, py?: number) => {
    const el = scroller.current
    if (!el) return
    const z = zoomRef.current, nz = Math.min(MAX_ZOOM, Math.max(1, target))
    if (nz === z) return
    const box = el.getBoundingClientRect()
    const x = px ?? box.width / 2, y = py ?? box.height / 2
    const k = nz / z
    const sl = (el.scrollLeft + x) * k - x, st = (el.scrollTop + y) * k - y
    zoomRef.current = nz
    setZoom(nz)
    requestAnimationFrame(() => { el.scrollLeft = sl; el.scrollTop = st })
  }
  const zoomAtRef = useRef(zoomAt)
  useEffect(() => { zoomAtRef.current = zoomAt })
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const box = el.getBoundingClientRect()
      zoomAtRef.current(zoomRef.current * Math.exp(-Math.max(-300, Math.min(300, e.deltaY)) * 0.0015), e.clientX - box.left, e.clientY - box.top)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement | null; return !!t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) }
    const down = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === ' ') {
        if ((e.target as HTMLElement | null)?.closest?.('button, a, input, select, textarea, [role="tab"]')) return // Space still presses the focused control
        e.preventDefault()
        if (!space.current) { space.current = true; setSpaceHeld(true) }
      }
      else if (e.key === '+' || e.key === '=') zoomAtRef.current(zoomRef.current * 1.25)
      else if (e.key === '-') zoomAtRef.current(zoomRef.current / 1.25)
      else if (e.key === '0') zoomAtRef.current(1)
    }
    const up = (e: KeyboardEvent) => { if (e.key === ' ') { space.current = false; setSpaceHeld(false) } }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => { el.removeEventListener('wheel', onWheel); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  }, [src0])
  const panStart = (e: React.PointerEvent) => {
    if (pan.current) panEnd() // a drag whose release was never seen
    if (!(e.button === 1 || e.button === 2 || (e.button === 0 && space.current))) return
    const el = scroller.current
    if (!el) return
    e.preventDefault()
    pan.current = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop, moved: false, button: e.button }
    el.setPointerCapture(e.pointerId)
    setPanning(true)
  }
  const panMove = (e: React.PointerEvent) => {
    const p = pan.current, el = scroller.current
    if (!p || !el) return
    if (e.buttons === 0) { panEnd(); return } // the button was released without us hearing about it
    if (Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y) > 3) p.moved = true
    el.scrollLeft = p.sl - (e.clientX - p.x)
    el.scrollTop = p.st - (e.clientY - p.y)
  }
  function panEnd() {
    if (!pan.current) return
    // Only a left-button (Space) drag is followed by a click; right and middle drags never produce one, so there is nothing to swallow.
    if (pan.current.moved && pan.current.button === 0) { panned.current = true; setTimeout(() => { panned.current = false }, 0) }
    pan.current = null
    setPanning(false)
  }

  const tabs = (
    <div className="guide-tabs" role="tablist">
      <button role="tab" aria-selected={tab === 'mat'} className={tab === 'mat' ? 'on' : ''} onClick={() => setTab('mat')}><i>1</i>Mat setup</button>
      <button role="tab" aria-selected={tab === 'dots'} className={tab === 'dots' ? 'on' : ''} onClick={() => setTab('dots')}><i>2</i>Dots ({placed.length})</button>
      <button role="tab" aria-selected={tab === 'laser'} className={tab === 'laser' ? 'on' : ''} onClick={() => setTab('laser')}><i>3</i>Laser</button>
    </div>
  )


  if (!src0) {
    return (
      <div className="calfs" role="dialog" aria-modal="true" aria-label="Calibrate camera">
        <div className="calfs-head"><h2>Calibrate camera</h2><span className="grow" /><Button variant="ghost" onClick={onClose}>Close</Button></div>
        <p className="muted cal-empty">Pick a camera first (Device settings, Camera), save it, then come back to calibrate it.</p>
      </div>
    )
  }
  return (
    <div className="calfs" role="dialog" aria-modal="true" aria-label="Calibrate camera">
      <div className="calfs-head">
        <h2>Calibrate camera</h2>
        <span className="grow" />
        {moving && <button type="button" className="estop" onClick={onStop} title="Stop (Esc)"><IconOctagon size={18} />Stop</button>}
        <div className="cal-laser" role="group" aria-label="Laser">
          <span className={`small mono ${needHome ? 'error' : 'muted'}`} title={needHome ? 'The laser has not been homed, so its position is unknown' : 'Laser position'}>
            {!machine.connected ? 'laser offline' : needHome ? 'not homed' : `laser X ${round1(laser.pos.x)} Y ${round1(laser.pos.y)}`}
          </span>
          {!machine.connected && <Button size="sm" variant="primary" disabled={reconnecting} onClick={reconnect}>{reconnecting ? 'Reconnecting…' : 'Reconnect'}</Button>}
          <Button size="sm" variant={needHome ? 'primary' : 'ghost'} disabled={!machine.connected || laser.busy} onClick={home}>Home</Button>
        </div>
        <div className="cal-zoom" role="group" aria-label="Zoom the picture" title="Mouse wheel zooms. Right-drag, middle-drag or Space + drag moves the picture. Keys: + - 0">
          <Button size="sm" variant="ghost" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => zoomAt(zoomRef.current / 1.25)}>−</Button>
          <span className="mono small">{Math.round(zoom * 100)} %</span>
          <Button size="sm" variant="ghost" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => zoomAt(zoomRef.current * 1.25)}>+</Button>
          <Button size="sm" variant="ghost" disabled={zoom === 1} onClick={() => zoomAt(1)}>Fit</Button>
        </div>
        <Button size="sm" variant="ghost" aria-pressed={panel} onClick={() => setPanel(!panel)}>{panel ? 'Hide panel' : 'Show panel'}</Button>
        {tabs}
        <Button variant="ghost" aria-label="Close" onClick={close}><IconX size={18} /></Button>
      </div>
      <div className="cal-profiles" role="group" aria-label="Calibration profile">
        <label className="small muted" htmlFor="cal-profile">Profile</label>
        <select id="cal-profile" className="bb-input" value={editId ?? '__new'} onChange={(e) => pickProfile(e.target.value)}>
          {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === activeId ? ' (in use)' : ''}</option>)}
          <option value="__new">＋ New profile</option>
        </select>
        <Input aria-label="Profile name" className="cal-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && nameDirty && !dotsDirty && name.trim()) { e.preventDefault(); void rename() } }} />
        {nameDirty && !dotsDirty && <Button size="sm" disabled={saving || !name.trim()} onClick={rename}>Rename</Button>}
        {prof && (prof.id === activeId
          ? <span className="small ok">In use</span>
          : <Button size="sm" disabled={saving || dirty} title={dirty ? 'Save or discard the changes first' : undefined} onClick={useProfile}>Use this profile</Button>)}
        {prof && prof.source && prof.source !== (cam.device || cam.url) && <span className="small muted" title={prof.source}>made for another camera</span>}
        {prof && <Button size="sm" variant="ghost" disabled={saving} onClick={deleteProfile}>Delete</Button>}
        <span className="grow" />
        {dirty && <span className="small muted">Unsaved changes</span>}
        {prof && <Button size="sm" disabled={placed.length < 4 || !fit || saving} onClick={() => save(true)}>Save as new</Button>}
        <Button variant="primary" disabled={saving || (!!prof && !dirty) || (dotsDirty || !prof ? placed.length < 4 || !fit : !name.trim())} onClick={() => save(false)}>{saving ? 'Saving…' : prof ? 'Save changes' : 'Save profile'}</Button>
      </div>
      <div className={`calm ${panel ? '' : 'nopanel'}`}>
        {panel && <aside className="calm-side">
          {tab === 'laser' ? (
            <>
              <h4>Laser</h4>
              <p className="hint small">Move the head out of the camera's view if it hides part of the mat; the picture refreshes when it stops.</p>
              <LaserMove cfg={cfg} m={machine} laser={laser} act={act} />
              <div className="row">
                <Button size="sm" disabled={!canMove} onClick={() => park(cfg.bedHeight)}>Park at back</Button>
                <Button size="sm" disabled={!canMove} onClick={() => park(0)}>Park at front</Button>
              </div>
              {moveMsg && <p className="small error">{moveMsg}</p>}
              {!canMove && <p className="small muted">{!machine.connected ? 'The laser is not connected.' : laser.needHome ? 'Home the laser first: press the home button in the pad.' : 'The laser is busy or in alarm.'}</p>}
            </>
          ) : tab === 'mat' ? (
            <>
              <p className="hint small">Lay the calibration mat flat on the bed and tell Burnbox where its dots are. Then click the corner dots in the picture.</p>
              <h4>Mat</h4>
              <div className="cal-grid">
                {field('cols', 'Dots in X', undefined, 1, true)}{field('rows', 'Dots in Y', undefined, 1, true)}
                {field('pitch', 'Spacing', 'mm', 0.05)}
                <NumField label="Dot width" unit="mm" aria-label="Dot width" step={0.05} value={dotMm} onChange={(e) => { const v = Number(e.target.value); if (v > 0) setDotMm(v) }} />
              </div>
              <p className="hint small">
                Column 1, row 1 is the dot at the <b>front-left</b> of the bed, close to where the head goes when homed (X 0, Y 0). Your camera may show the bed mirrored or turned,
                so do not go by the picture's lower-left: home the laser and look where the head goes. If it turns out wrong, use the orientation tools on the Dots tab.
              </p>
              <h4>Position on the bed</h4>
              <p className="hint small">Where the lower-left dot (front-left) sits. Nudge in 0.1 mm steps or move the laser over it.</p>
              <div className="cal-grid">
                {field('originX', 'Lower-left X', 'mm', 0.1, false, true)}{field('originY', 'Lower-left Y', 'mm', 0.1, false, true)}
              </div>
              <Button size="sm" disabled={!actOk} onClick={() => anchorTo(0, 0)}>Lower-left dot is under the laser</Button>
              <p className={`small ${outside ? 'error' : 'muted'}`}>
                The dots cover X {round1(lo.x)} to {round1(hi.x)} mm and Y {round1(lo.y)} to {round1(hi.y)} mm{outside ? `, which reaches outside the bed (${cfg.bedWidth} × ${cfg.bedHeight} mm)` : ''}.
              </p>
              <p className="small muted">Move the laser from the Laser tab.</p>
            </>
          ) : (
            <>
            <div className="cal-tools">
              <h4>Orientation</h4>
              <p className="hint small">Home the laser: its head goes to the front-left (X 0, Y 0). If the picture shows it elsewhere, the dots are numbered the wrong way round.</p>
              <div className="row">
                <Button size="sm" variant={locating ? 'primary' : 'default'} disabled={!actOk || placed.length < 4 || !fit} title={!actOk ? 'Connect and home the laser, and wait until it stands still' : undefined}
                  onClick={() => { setOrient(null); setLocating(!locating) }}>{locating ? 'Click the laser head in the picture…' : 'Check with the laser'}</Button>
              </div>
              <div className="row">
                <Button size="sm" variant="ghost" disabled={!placed.length} onClick={() => flipDots(FLIPS[1])} title="Swap front and back">Flip rows</Button>
                <Button size="sm" variant="ghost" disabled={!placed.length} onClick={() => flipDots(FLIPS[2])} title="Swap left and right">Flip columns</Button>
                <Button size="sm" variant="ghost" disabled={!placed.length} onClick={() => flipDots(FLIPS[3])}>Turn 180°</Button>
                <span className="grow" />
                <Button size="sm" variant="ghost" disabled={!placed.length} onClick={copyTable}>Copy table</Button>
              </div>
              {orient && <p className="small">{orient.msg}</p>}
              {orient?.flip && <Button size="sm" variant="primary" onClick={() => flipDots(orient.flip!)}>Apply: {orient.flip.label}</Button>}
            </div>
            <div className="cal-list" role="list" aria-label="Placed dots">
              {next && <div className="cal-next" role="listitem">Next: <b>{next[0] + 1},{next[1] + 1}</b> <span className="muted">{(() => { const t = matPoint(grid, next[0], next[1]); return `X ${t.x} Y ${t.y} mm` })()}</span></div>}
              {placed.length === 0 && <p className="muted small">No dots yet. Click them in the picture.</p>}
              {placed.map((p, n) => {
                const e = errOf(p), t = matPoint(grid, p.i, p.j)
                return (
                  <div key={`${p.i}-${p.j}`} role="listitem" className={`cal-row ${sel === n ? 'on' : ''}`} onClick={() => setSel(n)}>
                    <b>{p.i + 1},{p.j + 1}</b>
                    <span className="muted">X {t.x} Y {t.y}</span>
                    <span className={e !== null && e > 2 ? 'error' : 'muted'}>{e === null ? '' : `${e.toFixed(1)} mm`}</span>
                    <button aria-label={`Remove dot ${p.i + 1},${p.j + 1}`} onClick={(ev) => { ev.stopPropagation(); removeDot(n) }}><IconX size={12} /></button>
                  </div>
                )
              })}
            </div>
            {sel !== null && placed[sel] && (
              <div className="cal-sel">
                <b>Dot {placed[sel].i + 1},{placed[sel].j + 1}</b>
                <span className="small muted">Check the fit with the laser: send the head to this dot, or tell Burnbox this dot is under the head.</span>
                <div className="row">
                  <Button size="sm" disabled={!canMove} onClick={() => goToDot(placed[sel].i, placed[sel].j)}>Move laser here</Button>
                  <Button size="sm" disabled={!actOk} onClick={() => anchorTo(placed[sel].i, placed[sel].j)}>It is under the laser</Button>
                </div>
                {needHome && <span className="small error">The laser is not homed, so its position is unknown. Press Home (top right) first.</span>}
                {moveMsg && <span className="small error">{moveMsg}</span>}
              </div>
            )}
            </>
          )}
        </aside>}

        <section className="calm-main">
          <div className="cal-bar">
            {locating ? (
              <p className="guide-note"><b>Click the laser head in the picture.</b> Burnbox checks whether the dots are numbered the right way round from where it is.</p>
            ) : next ? (
              <p className="guide-note">Click the dot at <b>{where(grid, next[0], next[1])}</b>. ({placed.length} placed){placed.length >= 4 ? ' With four corners placed you can also press Find all dots.' : ''}</p>
            ) : (
              <p className="guide-note">Guided points done. Press Find all dots to let Burnbox pick up the rest, or click other dots yourself and drag points to correct them.</p>
            )}
            {auto && <p className="small muted cal-fit">{auto}</p>}
            <p className={`cal-fit small ${fit && placed.length >= 4 ? (fit.rms > 1 ? 'error' : 'ok') : 'muted'}`}>
              {fit && placed.length >= 4 ? `Average error ${fit.rms.toFixed(2)} mm over ${placed.length} points${fit.k1 !== 0 ? ', lens distortion corrected' : ''}.` : 'The error shows once four points are placed.'}
            </p>
            <div className="row">
              <Button size="sm" disabled={!placed.length} onClick={() => { setPlaced(placed.slice(0, -1)); setSel(null) }}>Undo</Button>
              <Button size="sm" variant="ghost" disabled={!placed.length} onClick={() => { setPlaced([]); setSel(null) }}>Start over</Button>
              <Button size="sm" variant="ghost" onClick={() => { setFailed(false); setStamp(Date.now()) }}>New snapshot</Button>
              <Button size="sm" disabled={placed.length < 4 || !fit} onClick={findAll}>Find all dots</Button>
              <span className="grow" />
            </div>
            <p className="small muted cal-fit">Mouse wheel zooms the picture (up to {MAX_ZOOM}×). Right-drag or Space + drag moves it.</p>
            {error && <p className="small error cal-fit">{error}</p>}
            {moveMsg && <p className="small error cal-fit">{moveMsg}</p>}
          </div>
          <div className={`cal-scroll ${panning ? 'panning' : spaceHeld ? 'space' : ''}`} ref={scroller} onPointerDown={panStart} onPointerMove={panMove} onPointerUp={panEnd} onPointerCancel={panEnd} onContextMenu={(e) => e.preventDefault()}>
          <div className="cal-stage" style={{ width: `${zoom * 100}%` }}>
            {failed && <p className="error">No picture. Check the camera in Device settings.</p>}
            <img ref={img} key={stamp} crossOrigin={cors ? 'anonymous' : undefined} src={src0.includes('?') ? src0 : `${src0}?t=${stamp}`} alt="camera snapshot"
              onLoad={(e) => onImage(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} onError={() => (cors ? setCors(false) : setFailed(true))} />
            {size && (
              <svg ref={svg} className={locating ? 'locating' : ''} viewBox={`0 0 ${size[0]} ${size[1]}`} onClick={click} onPointerMove={move} onPointerUp={drop} role="application" aria-label="Calibration points">
                {fit && placed.length >= 4 && placed.length < 40 && Array.from({ length: grid.cols * grid.rows }, (_, n) => {
                  const c = bedToCam(fit, matPoint(grid, n % grid.cols, Math.floor(n / grid.cols)))
                  return <circle key={n} cx={c.x} cy={c.y} r={r * 0.3} className="cal-pred" />
                })}
                {placed.map((p, n) => (
                  <g key={n} onPointerDown={(e) => { if (e.button !== 0 || space.current) return; setSel(n); grab(n, e) }} className={`cal-pt ${sel === n ? 'sel' : ''}`}>
                    <circle cx={p.cam.x} cy={p.cam.y} r={placed.length > 40 ? r * 0.6 : r} />
                    <circle cx={p.cam.x} cy={p.cam.y} r={r * 0.25} className="dot" />
                    {(placed.length <= 60 || sel === n) && <text x={p.cam.x + r * 1.1} y={p.cam.y - r * 1.1} fontSize={r * 1.5} className="cal-lbl">{p.i + 1},{p.j + 1}</text>}
                  </g>
                ))}
                {fit && placed.length >= 4 && posOk && (() => {
                  const h = bedToCam(fit, laser.pos)
                  return (
                    <g className="cal-head" aria-label="Laser position">
                      <circle cx={h.x} cy={h.y} r={r * 1.6} /><path d={`M${h.x - r * 2.6} ${h.y}H${h.x + r * 2.6}M${h.x} ${h.y - r * 2.6}V${h.y + r * 2.6}`} />
                      <text x={h.x + r * 2} y={h.y + r * 3.2} fontSize={r * 1.5}>laser</text>
                    </g>
                  )
                })()}
                {next && fit && placed.length >= 4 && (() => { const c = bedToCam(fit, matPoint(grid, next[0], next[1])); return <circle cx={c.x} cy={c.y} r={r * 1.8} className="cal-hint" /> })()}
              </svg>
            )}
          </div>
          </div>
        </section>
      </div>
    </div>
  )
}
