import { useEffect, useMemo, useRef, useState } from 'react'
import { api, type ConfigResponse, type MachineState } from '../../lib/api'
import { bedToCam, camToBed, DEFAULT_GRID, fitCamera, matPoint, type CameraCalibration, type MatGrid, type Pair, type Pt } from '../../lib/calibration'
import { autoMatch, toGray } from '../../lib/dots'
import { machineToBed } from '../../lib/prefs'
import { Button, IconX, NumField, Sheet } from '../../components'
import { LaserMove } from '../workspace/LaserMove'
import type { Laser } from '../workspace/useLaser'
import '../guide/guide.css'
import './calibrate.css'

type Placed = { i: number; j: number; cam: Pt }
type Tab = 'mat' | 'dots'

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
  onClose: () => void
  onSaved: (c: ConfigResponse) => void
  onNotify: (msg: string, error?: boolean) => void
}

/**
 * Calibrate the camera against the printed mat: click its corner dots in a snapshot, let Burnbox find the rest,
 * and save the fit (with the mat and the dots, so it can be opened and edited again) in the configuration.
 */
export function CalibrateModal({ cfg, machine, laser, act, onClose, onSaved, onNotify }: Props) {
  const cam = cfg.config.camera ?? {}
  const saved = cam.calibration
  const src0 = cam.device ? '/api/camera/snapshot' : cam.url
  const [stamp, setStamp] = useState(() => Date.now())
  const [size, setSize] = useState<[number, number] | null>(null)
  const [failed, setFailed] = useState(false)
  const [cors, setCors] = useState(true) // read pixels for auto-detection; some network cameras only load without it
  const [grid, setGrid] = useState<MatGrid>(() => saved?.grid
    ? { cols: saved.grid.cols, rows: saved.grid.rows, pitch: saved.grid.pitch, originX: saved.grid.originX, originY: saved.grid.originY }
    // The mat's dots span 290 x 190 mm; by default assume it is centred on the bed.
    : { ...DEFAULT_GRID, originX: Math.max(0, round1((cfg.bedWidth - (DEFAULT_GRID.cols - 1) * DEFAULT_GRID.pitch) / 2)), originY: Math.max(0, round1((cfg.bedHeight - (DEFAULT_GRID.rows - 1) * DEFAULT_GRID.pitch) / 2)) })
  const [dotMm, setDotMm] = useState(saved?.grid?.dot ?? 6.15)
  const [placed, setPlaced] = useState<Placed[]>(() => saved?.points?.map((p) => ({ i: p.i, j: p.j, cam: { x: p.x, y: p.y } })) ?? [])
  const [tab, setTab] = useState<Tab>(saved?.points?.length ? 'dots' : 'mat') // the form first; the list of dots once they are placed
  const [sel, setSel] = useState<number | null>(null)
  const [auto, setAuto] = useState('')
  const [saving, setSaving] = useState(false)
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
  const dirty = placed.length > 0 && now !== was

  const close = () => { if (!dirty || window.confirm('Discard the calibration changes?')) onClose() }

  const persist = async (calibration: CameraCalibration | null) => {
    setSaving(true); setError('')
    try {
      onSaved(await api.saveSetup({ ...cfg.config, camera: { ...cfg.config.camera, calibration } }))
      onNotify(calibration ? 'Camera calibration saved' : 'Camera calibration removed')
    } catch (e) { setError((e as Error).message) } finally { setSaving(false) }
  }
  const save = () => {
    if (!fit) return
    void persist({ ...fit, grid: { ...grid, dot: dotMm }, points: placed.map((p) => ({ i: p.i, j: p.j, x: p.cam.x, y: p.cam.y })) })
  }
  const removeSaved = () => { if (window.confirm('Remove the saved camera calibration?')) void persist(null) }

  const toImage = (e: { clientX: number; clientY: number }): Pt => {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
    return { x: p.x, y: p.y }
  }

  const click = (e: React.MouseEvent) => {
    if (!size || drag.current !== null) return
    const at = toImage(e)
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
    if (saved && (saved.size[0] !== w || saved.size[1] !== h) && placed.length && dirty === false) {
      setPlaced([]); setAuto('The camera picture has a different size than when it was calibrated, so the saved dots were cleared.')
    }
    setSize([w, h])
  }

  // The gantry and its cable chain can hide part of the mat: after the head has moved, take a fresh snapshot.
  const status = machine.status
  const prev = useRef(status)
  useEffect(() => {
    if (/^(Jog|Run|Home)/.test(prev.current) && status === 'Idle') { setFailed(false); setStamp(Date.now()) }
    prev.current = status
  }, [status])

  const canMove = laser.canMove
  const useLaserPos = () => {
    const p = machineToBed({ x: machine.wpos[0], y: machine.wpos[1] }, cfg.config.origin, cfg.bedWidth, cfg.bedHeight)
    setGrid({ ...grid, originX: round1(p.x), originY: round1(p.y) }); setPlaced([])
  }
  const field = (key: keyof MatGrid, label: string, unit?: string, step = 1, int = false) => (
    <NumField label={label} unit={unit} aria-label={label} step={step} value={grid[key]}
      onChange={(e) => {
        const v = Number(e.target.value)
        if (!Number.isFinite(v)) return
        setGrid({ ...grid, [key]: int ? Math.max(2, Math.round(v)) : v }); setPlaced([]); setSel(null)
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
  const r = size ? Math.max(4, Math.max(...size) / 160) : 6

  const tabs = (
    <div className="guide-tabs" role="tablist">
      <button role="tab" aria-selected={tab === 'mat'} className={tab === 'mat' ? 'on' : ''} onClick={() => setTab('mat')}><i>1</i>Mat setup</button>
      <button role="tab" aria-selected={tab === 'dots'} className={tab === 'dots' ? 'on' : ''} onClick={() => setTab('dots')}><i>2</i>Dots ({placed.length})</button>
    </div>
  )

  if (!src0) {
    return <Sheet title="Calibrate camera" onClose={onClose}><p className="muted cal-empty">Pick a camera first (Device settings, Camera), save it, then come back to calibrate it.</p></Sheet>
  }
  return (
    <Sheet full title="Calibrate camera" actions={tabs} onClose={close}>
      <div className="calm">
        <aside className="calm-side">
          {tab === 'mat' ? (
            <>
              <p className="hint small">Lay the calibration mat flat on the bed and tell Burnbox where its dots are. Then click the corner dots in the picture.</p>
              <h4>Mat</h4>
              <div className="cal-grid">
                {field('cols', 'Dots in X', undefined, 1, true)}{field('rows', 'Dots in Y', undefined, 1, true)}
                {field('pitch', 'Spacing', 'mm', 0.05)}
                <NumField label="Dot width" unit="mm" aria-label="Dot width" step={0.05} value={dotMm} onChange={(e) => { const v = Number(e.target.value); if (v > 0) setDotMm(v) }} />
              </div>
              <h4>Position on the bed</h4>
              <p className="hint small">Where the lower-left dot (front-left) sits. Nudge in 0.1 mm steps or move the laser over it.</p>
              <div className="cal-grid">
                {field('originX', 'Lower-left X', 'mm', 0.1)}{field('originY', 'Lower-left Y', 'mm', 0.1)}
              </div>
              <Button size="sm" disabled={!canMove && !machine.connected} onClick={useLaserPos}>Lower-left dot is under the laser</Button>
              <p className={`small ${outside ? 'error' : 'muted'}`}>
                The dots cover X {round1(lo.x)} to {round1(hi.x)} mm and Y {round1(lo.y)} to {round1(hi.y)} mm{outside ? `, which reaches outside the bed (${cfg.bedWidth} × ${cfg.bedHeight} mm)` : ''}.
              </p>
              <h4>Laser</h4>
              <p className="hint small">Move the head out of the camera's view if it hides part of the mat; the picture refreshes when it stops.</p>
              <LaserMove cfg={cfg} m={machine} laser={laser} act={act} />
              <div className="row">
                <Button size="sm" disabled={!canMove} onClick={() => laser.goTo({ x: laser.pos.x, y: cfg.bedHeight })}>Park at back</Button>
                <Button size="sm" disabled={!canMove} onClick={() => laser.goTo({ x: laser.pos.x, y: 0 })}>Park at front</Button>
              </div>
              {!canMove && <p className="small muted">{!machine.connected ? 'The laser is not connected.' : laser.needHome ? 'Home the laser first: press the home button in the pad.' : 'The laser is busy or in alarm.'}</p>}
            </>
          ) : (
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
          )}
        </aside>

        <section className="calm-main">
          <div className="cal-bar">
            {next ? (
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
              {saved && <span className="small muted">{dirty ? 'Unsaved changes' : `Saved: ${saved.rms.toFixed(2)} mm`}</span>}
              {saved && <Button size="sm" variant="ghost" disabled={saving} onClick={removeSaved}>Remove saved</Button>}
              <Button variant="primary" disabled={placed.length < 4 || !fit || saving || (!dirty && !!was)} onClick={save}>{saving ? 'Saving…' : saved ? 'Save changes' : 'Save calibration'}</Button>
            </div>
            {error && <p className="small error cal-fit">{error}</p>}
          </div>
          <div className="cal-stage">
            {failed && <p className="error">No picture. Check the camera in Device settings.</p>}
            <img ref={img} key={stamp} crossOrigin={cors ? 'anonymous' : undefined} src={src0.includes('?') ? src0 : `${src0}?t=${stamp}`} alt="camera snapshot"
              onLoad={(e) => onImage(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} onError={() => (cors ? setCors(false) : setFailed(true))} />
            {size && (
              <svg ref={svg} viewBox={`0 0 ${size[0]} ${size[1]}`} onClick={click} onPointerMove={move} onPointerUp={drop} role="application" aria-label="Calibration points">
                {fit && placed.length >= 4 && placed.length < 40 && Array.from({ length: grid.cols * grid.rows }, (_, n) => {
                  const c = bedToCam(fit, matPoint(grid, n % grid.cols, Math.floor(n / grid.cols)))
                  return <circle key={n} cx={c.x} cy={c.y} r={r * 0.3} className="cal-pred" />
                })}
                {placed.map((p, n) => (
                  <g key={n} onPointerDown={(e) => { setSel(n); grab(n, e) }} className={`cal-pt ${sel === n ? 'sel' : ''}`}>
                    <circle cx={p.cam.x} cy={p.cam.y} r={placed.length > 40 ? r * 0.6 : r} />
                    <circle cx={p.cam.x} cy={p.cam.y} r={r * 0.25} className="dot" />
                    {(placed.length <= 60 || sel === n) && <text x={p.cam.x + r * 1.1} y={p.cam.y - r * 1.1} fontSize={r * 1.5} className="cal-lbl">{p.i + 1},{p.j + 1}</text>}
                  </g>
                ))}
                {next && fit && placed.length >= 4 && (() => { const c = bedToCam(fit, matPoint(grid, next[0], next[1])); return <circle cx={c.x} cy={c.y} r={r * 1.8} className="cal-hint" /> })()}
              </svg>
            )}
          </div>
        </section>
      </div>
    </Sheet>
  )
}
