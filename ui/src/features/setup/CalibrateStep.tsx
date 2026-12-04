import { useEffect, useMemo, useRef, useState } from 'react'
import type { DraftProps } from '../../lib/draft'
import { api, type MachineState } from '../../lib/api'
import { machineToBed } from '../../lib/prefs'
import { autoMatch, toGray } from '../../lib/dots'
import { bedToCam, camToBed, DEFAULT_GRID, fitCamera, matPoint, type MatGrid, type Pair, type Pt } from '../../lib/calibration'
import { Button, IconArrowDown, IconArrowLeft, IconArrowRight, IconArrowUp, IconX, NumField } from '../../components'
import './calibrate.css'

type Placed = { i: number; j: number; cam: Pt }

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

/** Pick the dots of the printed calibration mat in a camera snapshot; the fitted model flattens the camera view onto the bed. */
export function CalibrateStep({ draft, setDraft, machine }: DraftProps & { machine?: MachineState }) {
  const cam = draft.camera ?? {}
  const src0 = cam.device ? '/api/camera/snapshot' : cam.url
  const [stamp, setStamp] = useState(() => Date.now())
  const [size, setSize] = useState<[number, number] | null>(null)
  const [failed, setFailed] = useState(false)
  const [cors, setCors] = useState(true) // read pixels for auto-detection; some network cameras only load without it
  // The mat's dots span 290 x 190 mm; by default assume it is centred on the bed.
  const [grid, setGrid] = useState<MatGrid>(() => ({ ...DEFAULT_GRID, originX: Math.max(0, Math.round(((draft.bedWidth - (DEFAULT_GRID.cols - 1) * DEFAULT_GRID.pitch) / 2) * 10) / 10), originY: Math.max(0, Math.round(((draft.bedHeight - (DEFAULT_GRID.rows - 1) * DEFAULT_GRID.pitch) / 2) * 10) / 10) }))
  const [dotMm, setDotMm] = useState(6.15)
  const [auto, setAuto] = useState('')
  const img = useRef<HTMLImageElement>(null)
  const [moveErr, setMoveErr] = useState('')
  const [step, setStep] = useState(20)
  const moved = useRef(false)
  const [placed, setPlaced] = useState<Placed[]>([])
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<number | null>(null)
  const [tab, setTab] = useState<'mat' | 'dots'>('mat') // the form first; the list of dots once you start placing them
  const [sel, setSel] = useState<number | null>(null)

  const order = useMemo(() => queue(grid), [grid])
  const next = order.find(([i, j]) => !placed.some((p) => p.i === i && p.j === j))
  const pairs: Pair[] = placed.map((p) => ({ cam: p.cam, bed: matPoint(grid, p.i, p.j) }))
  const fit = useMemo(() => (size ? fitCamera(pairs, size) : null), [placed, grid, size]) // eslint-disable-line
  const saved = cam.calibration
  const errOf = (p: Placed) => {
    if (!fit) return null
    const b = camToBed(fit, p.cam), t = matPoint(grid, p.i, p.j)
    return Math.hypot(b.x - t.x, b.y - t.y)
  }
  const remove = (k: number) => { setPlaced(placed.filter((_, n) => n !== k)); setSel(null) }

  const toImage = (e: { clientX: number; clientY: number }): Pt => {
    const m = svg.current!.getScreenCTM()!.inverse()
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m)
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

  // The gantry and its cable chain can hide part of the mat: let the head be moved out of the camera's view from here.
  const prog = machine?.program
  const canMove = !!machine?.connected && !prog?.running && !machine.status.startsWith('Alarm') && !(!machine.homed && machine.settings?.$22 === '1')
  const here = machine ? machineToBed({ x: machine.wpos[0], y: machine.wpos[1] }, draft.origin, draft.bedWidth, draft.bedHeight) : { x: 0, y: 0 }
  const moveLaser = async (j: Parameters<typeof api.jog>[0]) => {
    setMoveErr('')
    try { await api.jog({ feed: 3000, ...j }); moved.current = true } catch (e) { setMoveErr((e as Error).message) }
  }
  // Once the head has stopped, take a fresh snapshot so the picture shows the mat without it in the way.
  const idle = machine?.status === 'Idle'
  useEffect(() => {
    if (idle && moved.current) { moved.current = false; setFailed(false); setStamp(Date.now()) }
  }, [idle])

  const useLaser = () => {
    if (!machine) return
    const p = machineToBed({ x: machine.wpos[0], y: machine.wpos[1] }, draft.origin, draft.bedWidth, draft.bedHeight)
    setGrid({ ...grid, originX: Math.round(p.x * 10) / 10, originY: Math.round(p.y * 10) / 10 }); setPlaced([])
  }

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

  const grid3 = (key: keyof MatGrid, label: string, unit?: string) => (
    <NumField label={label} unit={unit} aria-label={label} value={grid[key]} onChange={(e) => { setGrid({ ...grid, [key]: Number(e.target.value) }); setPlaced([]) }} />
  )

  if (!src0) return <p className="muted">Pick a camera first (Camera section), then come back to calibrate it.</p>
  const r = size ? Math.max(4, Math.max(...size) / 160) : 6
  return (
    <div className="cal">
      <div className="guide-tabs cal-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'mat'} className={tab === 'mat' ? 'on' : ''} onClick={() => setTab('mat')}><i>1</i>Mat setup</button>
        <button role="tab" aria-selected={tab === 'dots'} className={tab === 'dots' ? 'on' : ''} onClick={() => setTab('dots')}><i>2</i>Dots ({placed.length})</button>
      </div>
      <>
        {tab === 'mat' && (
          <>
            <p className="hint">
              Lay the calibration mat flat on the bed so its lower-left dot sits at the position below. Click the dots as asked.
              Four corners already straighten the perspective, more dots remove the lens curvature.
            </p>
            <div className="cal-grid">
              {grid3('cols', 'Dots in X')}{grid3('rows', 'Dots in Y')}{grid3('pitch', 'Spacing', 'mm')}
              {grid3('originX', 'Lower-left X', 'mm')}{grid3('originY', 'Lower-left Y', 'mm')}
              <NumField label="Dot width" unit="mm" aria-label="Dot width" step={0.05} value={dotMm} onChange={(e) => setDotMm(Number(e.target.value))} />
              {machine && <Button size="sm" className="cal-wide" onClick={useLaser}>Lower-left dot is under the laser</Button>}
            </div>
            {machine && (
              <div className="cal-move" role="group" aria-label="Move the laser out of the camera's view">
                <span className="small muted">Laser in the way? Move it out of view:</span>
                <Button size="sm" disabled={!canMove} onClick={() => moveLaser({ x: here.x, y: draft.bedHeight })}>Park at back</Button>
                <Button size="sm" disabled={!canMove} onClick={() => moveLaser({ x: here.x, y: 0 })}>Park at front</Button>
                <span className="cal-pad">
                  <Button size="sm" aria-label="Move laser left" disabled={!canMove} icon={<IconArrowLeft size={15} />} onClick={() => moveLaser({ dx: -step, dy: 0 })} />
                  <Button size="sm" aria-label="Move laser forward" disabled={!canMove} icon={<IconArrowDown size={15} />} onClick={() => moveLaser({ dx: 0, dy: -step })} />
                  <Button size="sm" aria-label="Move laser back" disabled={!canMove} icon={<IconArrowUp size={15} />} onClick={() => moveLaser({ dx: 0, dy: step })} />
                  <Button size="sm" aria-label="Move laser right" disabled={!canMove} icon={<IconArrowRight size={15} />} onClick={() => moveLaser({ dx: step, dy: 0 })} />
                </span>
                <NumField label="Step" unit="mm" aria-label="Jog step" value={step} onChange={(e) => setStep(Math.max(1, Number(e.target.value)))} />
                {!canMove && <span className="small muted">{machine.connected ? (machine.homed || machine.settings?.$22 !== '1' ? 'Busy or in alarm.' : 'Home the laser first.') : 'The laser is not connected.'}</span>}
                {moveErr && <span className="small error">{moveErr}</span>}
              </div>
            )}

          </>
        )}
        <div className="cal-bar">
          {next ? (
            <p className="guide-note">Click the dot at <b>{where(grid, next[0], next[1])}</b>. ({placed.length} placed){placed.length >= 4 ? ' With four corners placed you can also press Find all dots.' : ''}</p>
          ) : (
            <p className="guide-note">Guided points done. Press Find all dots to let Burnbox pick up the rest, or click other dots yourself and drag points to correct them.</p>
          )}
          {auto && <p className="small muted cal-fit">{auto}</p>}
          <p className={`cal-fit small ${fit ? (fit.rms > 1 ? 'error' : 'ok') : 'muted'}`}>
            {fit ? `Average error ${fit.rms.toFixed(2)} mm over ${placed.length} points${fit.k1 !== 0 ? ', lens distortion corrected' : ''}.` : 'The error shows once four points are placed.'}
          </p>
          <div className="row">
            <Button size="sm" disabled={!placed.length} onClick={() => setPlaced(placed.slice(0, -1))}>Undo</Button>
            <Button size="sm" variant="ghost" disabled={!placed.length} onClick={() => setPlaced([])}>Start over</Button>
            <Button size="sm" variant="ghost" onClick={() => { setFailed(false); setStamp(Date.now()) }}>New snapshot</Button>
            <Button size="sm" disabled={!fit} onClick={findAll}>Find all dots</Button>
            <span className="grow" />
            <Button variant="primary" disabled={!fit} onClick={() => fit && setDraft({ ...draft, camera: { ...cam, calibration: fit } })}>Use this calibration</Button>
          </div>
        </div>
        {saved && (
          <div className="row small">
            <span className="ok">A calibration is set ({saved.rms.toFixed(2)} mm). Save the settings to keep it.</span>
            <Button size="sm" variant="ghost" onClick={() => setDraft({ ...draft, camera: { ...cam, calibration: undefined } })}>Remove</Button>
          </div>
        )}
      </>
      <div className={`cal-work ${tab === 'dots' ? 'with-list' : ''}`}>
      <div className="cal-stage">
        {failed && <p className="error">No picture. Check the camera in the Camera section.</p>}
        <img ref={img} key={stamp} crossOrigin={cors ? 'anonymous' : undefined} src={src0.includes('?') ? src0 : `${src0}?t=${stamp}`} alt="camera snapshot"
          onLoad={(e) => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])} onError={() => (cors ? setCors(false) : setFailed(true))} />
        {size && (
          <svg ref={svg} viewBox={`0 0 ${size[0]} ${size[1]}`} onClick={click} onPointerMove={move} onPointerUp={drop} role="application" aria-label="Calibration points">
            {fit && placed.length < 40 && Array.from({ length: grid.cols * grid.rows }, (_, n) => {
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
            {next && fit && (() => { const c = bedToCam(fit, matPoint(grid, next[0], next[1])); return <circle cx={c.x} cy={c.y} r={r * 1.8} className="cal-hint" /> })()}
          </svg>
        )}
      </div>
      {tab === 'dots' && (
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
                <button aria-label={`Remove dot ${p.i + 1},${p.j + 1}`} onClick={(ev) => { ev.stopPropagation(); remove(n) }}><IconX size={12} /></button>
              </div>
            )
          })}
        </div>
      )}
      </div>
    </div>
  )
}
