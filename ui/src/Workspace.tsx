import { useEffect, useRef, useState } from 'react'
import { api, type ConfigResponse, type Job, type MachineState, type Point, type Zone } from './api'
import { fmtLen, machineToBed, prefsOf, snapDelta } from './prefs'
import { Version } from './Version'
import { MaterialCard } from './Material'
import { imageToDesign, loadImage, looksRed, parseSvg, svgToDesign, type ParsedSvg } from './importers'

type Props = { cfg: ConfigResponse; machine: MachineState; onScreen: (s: 'device' | 'app') => void; onCfg: (c: ConfigResponse) => void }

type Pending =
  | { kind: 'svg'; svg: ParsedSvg; ops: Record<string, 'cut' | 'engrave' | 'skip'> }
  | { kind: 'image'; file: File; img: HTMLImageElement; widthMM: number; invert: boolean; threshold: number; dither: boolean }

export function Workspace({ cfg, machine, onScreen, onCfg }: Props) {
  const [job, setJob] = useState<Job | null>(null)
  const [preview, setPreview] = useState<string | null>(() => localStorage.getItem('burnbox.preview'))
  const [pending, setPending] = useState<Pending | null>(null)
  const [error, setError] = useState('')
  const [confirmStart, setConfirmStart] = useState(false)
  const [ticked, setTicked] = useState<Record<number, boolean>>({})
  const checklist = cfg.config.checklist?.enabled ? cfg.config.checklist.items : []
  const allTicked = checklist.every((_, i) => ticked[i])
  const [tool, setTool] = useState<'zone' | null>(null)
  const [zone, setZone] = useState<Zone | null>(null)

  useEffect(() => { api.job().then(setJob).catch(() => {}) }, [])

  const act = async (f: () => Promise<unknown>) => {
    setError('')
    try { await f() } catch (e) { setError((e as Error).message) }
  }

  const openFile = async (file: File) => {
    setError('')
    const lower = file.name.toLowerCase()
    try {
      if (lower.endsWith('.svg')) {
        const svg = parseSvg(file.name, await file.text())
        const ops: Record<string, 'cut' | 'engrave' | 'skip'> = {}
        for (const c of svg.colors) ops[c] = looksRed(c) ? 'cut' : 'engrave'
        setPending({ kind: 'svg', svg, ops })
      } else if (/\.(png|jpe?g|webp|bmp|gif)$/.test(lower)) {
        const img = await loadImage(file)
        setPending({ kind: 'image', file, img, widthMM: Math.min(100, cfg.bedWidth - 10), invert: false, threshold: 128, dither: true })
      } else if (/\.(gcode|nc|gc|ngc|txt)$/.test(lower)) {
        const j = await api.uploadGcode(file.name, await file.text())
        setJob(j)
        setPreview(null)
        localStorage.removeItem('burnbox.preview')
      } else {
        throw new Error('Use SVG, PNG/JPG or G-code files')
      }
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const loadPending = async () => {
    if (!pending) return
    await act(async () => {
      if (pending.kind === 'svg') {
        setJob(await api.uploadDesign(svgToDesign(pending.svg, pending.ops)))
        setPreview(null)
        localStorage.removeItem('burnbox.preview')
      } else {
        const r = imageToDesign(pending.file.name, pending.img, pending, cfg.preset.lineInterval)
        setJob(await api.uploadDesign(r.design))
        setPreview(r.preview)
        try { localStorage.setItem('burnbox.preview', r.preview) } catch { /* too big to keep */ }
      }
      setPending(null)
    })
  }

  const prog = machine.program
  const running = !!prog?.running
  const jobRunning = running && prog?.kind === 'job'
  const paused = !!prog?.paused
  const alarm = machine.status.startsWith('Alarm')
  const needHome = machine.connected && !machine.homed && machine.settings?.$22 === '1'
  const canMove = machine.connected && !running && !alarm && !needHome
  const canRun = canMove && !!job

  return (
    <div className="app">
      <header className="top">
        <div className="brand"><span className="dot" />Burnbox</div>
        <StatusPill m={machine} name={cfg.config.name} watts={cfg.config.laserWatts || 20} />
        <button className="ghost small cog" title="Device settings" aria-label="Device settings" onClick={() => onScreen('device')}>⚙</button>
        <span className="grow" />
        <Version />
        <span className="muted small">{cfg.preset.name}</span>
        <button className="ghost small" onClick={() => onScreen('app')}>Settings</button>
      </header>

      {cfg.warnings.map((w) => <div key={w} className="banner warn">{w}</div>)}
      {machine.alarm && (
        <div className="banner danger">
          {machine.alarm}
          <span className="grow" />
          <button className="small" onClick={() => act(api.home)}>Home</button>
          <button className="small ghost" onClick={() => act(api.unlock)}>Unlock</button>
        </div>
      )}
      {error && <div className="banner danger" onClick={() => setError('')}>{error}</div>}

      <main className="layout">
        <nav className="tools card">
          <button className={`tool ${tool === 'zone' ? 'on' : ''}`} title="Zone: drag on the bed to mark an area"
            onClick={() => setTool(tool === 'zone' ? null : 'zone')}>
            <span className="ico">⬚</span>Zone
          </button>
          {tool === 'zone' && (
            <div className="tool-panel">
              {zone ? (
                <>
                  <div className="muted small">{fmtLen(zone.w, prefsOf(cfg.config).lengthUnit, 0)} × {fmtLen(zone.h, prefsOf(cfg.config).lengthUnit, 0)} at {zone.x.toFixed(0)}, {zone.y.toFixed(0)} mm</div>
                  <button className="ghost small" onClick={() => setZone(null)}>Clear</button>
                </>
              ) : (
                <div className="muted small">Drag on the bed to place a zone.</div>
              )}
            </div>
          )}
        </nav>

        <section className="stage card">
          <Bed cfg={cfg} job={job} preview={preview} machine={machine} locked={running}
            tool={tool} zone={zone} onZone={setZone}
            onMove={(p) => act(async () => setJob(await api.setOffset(p)))} onFile={openFile} />
        </section>

        <aside className="side">
          <JobCard unit={prefsOf(cfg.config).lengthUnit} job={job} onFile={openFile} onClear={() => act(async () => { await api.clearJob(); setJob(null) })} disabled={running} />

          <div className="card controls">
            {jobRunning ? (
              <>
                <Progress p={prog!} est={job?.analysis.estSeconds ?? 0} />
                <div className="btns">
                  {paused ? (
                    <button className="primary big" onClick={() => act(api.resume)}>Resume</button>
                  ) : (
                    <button className="big" onClick={() => act(api.pause)}>Pause</button>
                  )}
                  <button className="danger big" onClick={() => act(api.stop)}>Stop</button>
                </div>
              </>
            ) : confirmStart ? (
              <div className="confirm">
                {checklist.length ? (
                  <>
                    <p><b>Before you start</b></p>
                    <div className="checklist">
                    {checklist.map((it, i) => (
                      <label key={i} className="check">
                        <input type="checkbox" checked={!!ticked[i]} onChange={(e) => setTicked({ ...ticked, [i]: e.target.checked })} />
                        {it}
                      </label>
                    ))}
                    </div>
                  </>
                ) : (
                  <p><b>Ready to fire?</b> Lid closed, air assist on, material flat, and someone can reach the power switch or smart plug.</p>
                )}
                <div className="btns">
                  <button className="ghost" onClick={() => setConfirmStart(false)}>Cancel</button>
                  <button className="fire big" disabled={!allTicked} onClick={() => { setConfirmStart(false); act(api.start) }}>Start job</button>
                </div>
              </div>
            ) : (
              <>
                {prog && !prog.running && prog.kind === 'job' && (
                  <p className={prog.error ? 'error small' : 'ok small'}>
                    Last job: {prog.error ? `stopped (${prog.error})` : 'finished'}
                  </p>
                )}
                {needHome && !running && (
                  <p className="warn small">
                    Head position unknown. <button className="small" onClick={() => act(api.home)}>Home first</button>
                  </p>
                )}
                <div className="btns">
                  <button disabled={!canRun} onClick={() => act(api.frame)}>Frame</button>
                  {tool === 'zone' && zone ? (
                    <button className="primary big" disabled={!canMove} onClick={() => act(() => api.zone(zone))}>Run zone</button>
                  ) : (
                    <button className="fire big" disabled={!canRun} onClick={() => { setTicked({}); setConfirmStart(true) }}>Start</button>
                  )}
                </div>
                {running && <button className="danger" onClick={() => act(api.stop)}>Stop {prog?.kind}</button>}
              </>
            )}
          </div>

          <MaterialCard key={JSON.stringify(cfg.config.preset)} cfg={cfg} disabled={running} onSaved={onCfg} />
          <MachineCard pos={machineToBed({ x: machine.wpos[0], y: machine.wpos[1] }, cfg.config.origin, cfg.bedWidth, cfg.bedHeight)} m={machine} act={act} disabled={running} />
          <Camera cfg={cfg} />
        </aside>
      </main>

      {pending && (
        <ImportDialog pending={pending} setPending={setPending} onLoad={loadPending} onCancel={() => setPending(null)} />
      )}
    </div>
  )
}

function StatusPill({ m, name, watts }: { m: MachineState; name?: string; watts: number }) {
  const s = !m.connected ? 'Offline' : m.status.split(':')[0]
  const cls = !m.connected ? 'off' : s === 'Idle' ? 'idle' : s === 'Run' || s === 'Jog' || s === 'Home' ? 'run' : s === 'Hold' ? 'hold' : 'alarm'
  return <span className={`pill ${cls}`}><i />{s}{m.connected && (
        <span className="muted"> · <b className="dev-name">{name?.replace(/\s*\(\d+\s*W\)\s*$/i, '') || m.port}</b> <span className="dev-watts">({watts}W)</span></span>
      )}</span>
}

function fmtTime(s: number) {
  s = Math.max(0, Math.round(s))
  const m = Math.floor(s / 60)
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m > 0 ? `${m} min ${s % 60} s` : `${s} s`
}

function Progress({ p, est }: { p: NonNullable<MachineState['program']>; est: number }) {
  const pct = p.total ? (p.acked / p.total) * 100 : 0
  const elapsed = (Date.now() - new Date(p.startedAt).getTime()) / 1000
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t) }, [])
  return (
    <div className="progress">
      <div className="row"><b>{p.paused ? 'Paused' : 'Burning'} · {p.name}</b><span className="grow" /><span>{pct.toFixed(0)} %</span></div>
      <div className="bar"><div style={{ width: `${pct}%` }} /></div>
      <div className="muted small">{fmtTime(elapsed)} elapsed{est ? ` · about ${fmtTime(est - elapsed)} left` : ''}</div>
    </div>
  )
}

function JobCard({ unit, job, onFile, onClear, disabled }: { unit: 'mm' | 'in'; job: Job | null; onFile: (f: File) => void; onClear: () => void; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const b = job?.analysis.bounds
  return (
    <div className="card job">
      <input ref={input} type="file" hidden accept=".svg,.png,.jpg,.jpeg,.webp,.bmp,.gcode,.nc,.gc,.ngc"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} />
      {job && b ? (
        <>
          <div className="row">
            <b className="grow ellipsis">{job.name}</b>
            <button className="ghost small" disabled={disabled} onClick={onClear}>Remove</button>
          </div>
          <div className="muted small">
            {fmtLen(b.maxX - b.minX, unit)} × {fmtLen(b.maxY - b.minY, unit)} · about {fmtTime(job.analysis.estSeconds)}
          </div>
          <div className="legend small">
            {job.design?.layers.map((l) => <span key={l.op} className={l.op}>{l.op === 'cut' ? 'Cut' : 'Engrave lines'}</span>)}
            {job.design?.raster && <span className="raster">Engrave image</span>}
            {job.source === 'gcode' && <span className="gcode">G-code, its own settings</span>}
          </div>
          <button className="ghost small" disabled={disabled} onClick={() => input.current?.click()}>Open another file</button>
        </>
      ) : (
        <button className="dropzone" onClick={() => input.current?.click()}>
          <b>Open a file</b>
          <span className="muted small">SVG to cut or engrave, PNG/JPG to engrave, or G-code. You can also drop it on the bed.</span>
        </button>
      )}
    </div>
  )
}

function MachineCard({ pos, m, act, disabled }: { pos: Point; m: MachineState; act: (f: () => Promise<unknown>) => void; disabled: boolean }) {
  const [step, setStep] = useState(10)
  const jog = (dx: number, dy: number) => act(() => api.jog({ dx: dx * step, dy: dy * step, feed: 3000 }))
  return (
    <div className="card machine">
      <div className="row">
        <span className="mono">X {pos.x.toFixed(1)}</span>
        <span className="mono">Y {pos.y.toFixed(1)}</span>
        <span className="grow" />
        <button className="ghost small" disabled={!m.connected || disabled} onClick={() => act(api.home)}>Home</button>
        <button className="ghost small" disabled={!m.connected} onClick={() => act(api.unlock)}>Unlock</button>
      </div>
      <div className="jog">
        <span />
        <button disabled={disabled} onClick={() => jog(0, 1)}>↑</button>
        <span />
        <button disabled={disabled} onClick={() => jog(-1, 0)}>←</button>
        <select value={step} onChange={(e) => setStep(+e.target.value)}>
          {[1, 10, 50].map((s) => <option key={s} value={s}>{s} mm</option>)}
        </select>
        <button disabled={disabled} onClick={() => jog(1, 0)}>→</button>
        <span />
        <button disabled={disabled} onClick={() => jog(0, -1)}>↓</button>
        <span />
      </div>
    </div>
  )
}

function Camera({ cfg }: { cfg: ConfigResponse }) {
  const cam = cfg.config.camera ?? {}
  const [failed, setFailed] = useState(false)
  const [n, setN] = useState(0)
  const [frozen, setFrozen] = useState<string | null>(null) // paused: last frame as a still image
  const [paused, setPaused] = useState(false)
  const img = useRef<HTMLImageElement>(null)
  const [dims, setDims] = useState({ w: 4, h: 3 })
  const prefs = prefsOf(cfg.config)
  if (!cam.device && !cam.url) return null
  const src = cam.device ? `/api/camera/stream?n=${n}` : cam.url!

  const pause = () => {
    // Keep the last frame on screen; dropping the <img> closes the stream.
    try {
      const el = img.current!
      const c = document.createElement('canvas')
      c.width = el.naturalWidth
      c.height = el.naturalHeight
      c.getContext('2d')!.drawImage(el, 0, 0)
      setFrozen(c.toDataURL('image/jpeg', 0.9))
    } catch {
      setFrozen(null) // cross-origin network camera: can't copy the frame
    }
    setPaused(true)
  }
  const play = () => { setPaused(false); setFrozen(null); setFailed(false); setN(n + 1) }

  return (
    <div className="card camera">
      {failed ? (
        <button className="ghost small" onClick={play}>Camera unavailable, retry</button>
      ) : (
        <div className={`cam-wrap ${prefs.cameraView === 'bw' ? 'bw' : ''} ${prefs.cameraRotate ? 'rot' : ''}`}
          style={prefs.cameraRotate ? { aspectRatio: `${dims.h} / ${dims.w}`, ['--rot-w' as string]: `${(100 * dims.w) / dims.h}%` } : undefined}>
          {paused ? (
            frozen ? <img src={frozen} alt="paused camera frame" /> : <div className="cam-paused">Camera paused</div>
          ) : (
            <img ref={img} src={src} alt="laser camera" onError={() => setFailed(true)}
              onLoad={(e) => setDims({ w: e.currentTarget.naturalWidth || 4, h: e.currentTarget.naturalHeight || 3 })} />
          )}
          {paused && <span className="cam-badge" aria-label="paused">⏸</span>}
          <button className="cam-btn" title={paused ? 'Resume camera' : 'Pause camera'} onClick={paused ? play : pause}>
            {paused ? '▶' : '⏸'}
          </button>
        </div>
      )}
    </div>
  )
}

// ---------- Bed ----------

function Bed(props: {
  cfg: ConfigResponse; job: Job | null; preview: string | null; machine: MachineState; locked: boolean
  tool: 'zone' | null; zone: Zone | null; onZone: (z: Zone | null) => void
  onMove: (p: Point) => void; onFile: (f: File) => void
}) {
  const { cfg, job, preview, machine, locked, tool, zone, onZone, onMove, onFile } = props
  const W = cfg.bedWidth, H = cfg.bedHeight
  const prefs = prefsOf(cfg.config)
  const homeRight = !!cfg.config.origin?.endsWith('right')
  const homeBack = !!cfg.config.origin?.startsWith('back')
  const headPos = machineToBed({ x: machine.wpos[0], y: machine.wpos[1] }, cfg.config.origin, W, H)
  const svgRef = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<{ start: Point; from: Point } | null>(null)
  const [off, setOff] = useState<Point>(job?.offset ?? { x: 0, y: 0 })
  const [hover, setHover] = useState(false)
  const [zoneFrom, setZoneFrom] = useState<Point | null>(null)
  useEffect(() => { if (!drag) setOff(job?.offset ?? { x: 0, y: 0 }) }, [job, drag])

  const toBed = (e: React.PointerEvent | React.DragEvent): Point => {
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(svgRef.current!.getScreenCTM()!.inverse())
    return { x: pt.x, y: H - pt.y }
  }

  const inBed = (p: Point): Point => ({ x: Math.min(Math.max(p.x, 0), W), y: Math.min(Math.max(p.y, 0), H) })
  const b = job?.analysis.bounds
  const pad = 12
  const grid = []
  const gs = prefs.gridSpace
  // every fifth line is a major line
  for (let i = 0; i * gs <= W; i++) grid.push(<line key={'x' + i} x1={i * gs} y1={0} x2={i * gs} y2={H} className={i % 5 ? 'g1' : 'g5'} />)
  for (let i = 0; i * gs <= H; i++) grid.push(<line key={'y' + i} x1={0} y1={H - i * gs} x2={W} y2={H - i * gs} className={i % 5 ? 'g1' : 'g5'} />)

  // Keep everything the head travels to (overscan included) on the bed.
  const clamp = (p: Point): Point => {
    const e = job?.analysis.extent
    if (!e || e.empty) return p
    return {
      x: Math.min(Math.max(p.x, -e.minX), W - e.maxX),
      y: Math.min(Math.max(p.y, -e.minY), H - e.maxY),
    }
  }

  // Screen pixels to bed millimetres, for the pixel-based tolerances.
  const mmPerPx = () => (W + 2 * pad) / (svgRef.current?.getBoundingClientRect().width || W)
  const objTol = () => (prefs.snapObjects ? prefs.objectSnap * mmPerPx() : 0)
  const gridTol = prefs.snapGrid ? prefs.gridSnap : 0
  // Edges other things snap to: the bed, the zone and (for the zone) the job.
  const targets = (withJob: boolean) => {
    const xs = [0, W], ys = [0, H]
    if (zone) xs.push(zone.x, zone.x + zone.w), ys.push(zone.y, zone.y + zone.h)
    if (withJob && b && !b.empty) xs.push(b.minX + off.x, b.maxX + off.x), ys.push(b.minY + off.y, b.maxY + off.y)
    return { xs, ys }
  }
  const snapJob = (o: Point): Point => {
    if (!b || b.empty) return o
    const t = targets(false)
    const dx = snapDelta([b.minX + o.x, b.maxX + o.x], gs, gridTol, t.xs, objTol())
    const dy = snapDelta([b.minY + o.y, b.maxY + o.y], gs, gridTol, t.ys, objTol())
    return { x: o.x + dx, y: o.y + dy }
  }
  const snapPoint = (p: Point): Point => {
    const t = targets(true)
    return inBed({
      x: p.x + snapDelta([p.x], gs, gridTol, t.xs, objTol()),
      y: p.y + snapDelta([p.y], gs, gridTol, t.ys, objTol()),
    })
  }

  // Arrow keys nudge the job: Ctrl, plain and Shift use the step sizes from Settings.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (locked || tool || !b || b.empty || e.altKey || e.metaKey) return
      if (t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))) return
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
      if (!dir) return
      e.preventDefault()
      const step = e.ctrlKey ? prefs.nudgeCtrl : e.shiftKey ? prefs.nudgeShift : prefs.nudgeArrow
      const next = clamp({ x: off.x + dir[0] * step, y: off.y + dir[1] * step })
      setOff(next)
      onMove(next)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const d = (pts: Point[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${(p.x + off.x).toFixed(2)},${(H - p.y - off.y).toFixed(2)}`).join('')

  return (
    <div className={`bed ${hover ? 'drop' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setHover(true) }}
      onDragLeave={() => setHover(false)}
      onDrop={(e) => { e.preventDefault(); setHover(false); const f = e.dataTransfer.files[0]; if (f) onFile(f) }}>
      <svg ref={svgRef} viewBox={`${-pad} ${-pad} ${W + 2 * pad} ${H + 2 * pad}`}
        className={`${tool === 'zone' ? 'zoning' : ''} contrast-${prefs.gridContrast}`}
        onPointerDown={(e) => {
          if (tool !== 'zone' || locked) return
          e.currentTarget.setPointerCapture(e.pointerId)
          setZoneFrom(snapPoint(toBed(e)))
          onZone(null)
        }}
        onPointerMove={(e) => {
          if (zoneFrom) {
            const p = snapPoint(toBed(e))
            onZone({ x: Math.min(zoneFrom.x, p.x), y: Math.min(zoneFrom.y, p.y), w: Math.abs(p.x - zoneFrom.x), h: Math.abs(p.y - zoneFrom.y) })
            return
          }
          if (!drag) return
          const p = toBed(e)
          setOff(clamp(snapJob({ x: drag.from.x + p.x - drag.start.x, y: drag.from.y + p.y - drag.start.y })))
        }}
        onPointerUp={() => {
          if (zoneFrom) { setZoneFrom(null); if (zone && (zone.w < 2 || zone.h < 2)) onZone(null); return }
          if (drag) { setDrag(null); onMove(off) }
        }}>
        <rect x={0} y={0} width={W} height={H} className="plate" />
        {grid}
        {/* The bed is always drawn with the front at the bottom; the home marker sits on the machine's origin corner. */}
        <circle cx={homeRight ? W : 0} cy={homeBack ? 0 : H} r={2.2} className="home" />
        <text x={homeRight ? W : 0} y={homeBack ? -4 : H + 9} className="lbl" textAnchor={homeRight ? 'end' : 'start'} dx={homeRight ? -4 : 4}>Home</text>
        <text x={homeRight ? 0 : W} y={H + 9} className="lbl" textAnchor={homeRight ? 'start' : 'end'}>{W} mm</text>
        <text x={W / 2} y={H + 9} className="lbl" textAnchor="middle">front</text>
        <text x={-3} y={0} className="lbl" textAnchor="end" dominantBaseline="hanging">{H}</text>

        {job && b && !b.empty && (
          <g className={`job ${locked || tool ? '' : 'movable'}`}
            onPointerDown={(e) => {
              if (locked || tool) return
              ;(e.target as Element).setPointerCapture?.(e.pointerId)
              setDrag({ start: toBed(e), from: off })
            }}>
            <rect className="hit" style={{ strokeWidth: prefs.clickTolerance * 2 }} x={b.minX + off.x} y={H - b.maxY - off.y} width={b.maxX - b.minX} height={b.maxY - b.minY} />
            <rect className="bbox" x={b.minX + off.x} y={H - b.maxY - off.y} width={b.maxX - b.minX} height={b.maxY - b.minY} />
            {job.design?.raster && (preview ? (
              <image href={preview} x={job.design.raster.x + off.x}
                y={H - off.y - job.design.raster.y - job.design.raster.height * job.design.raster.pixelSize}
                width={job.design.raster.width * job.design.raster.pixelSize}
                height={job.design.raster.height * job.design.raster.pixelSize}
                preserveAspectRatio="none" style={{ imageRendering: 'pixelated' }} />
            ) : (
              <rect className="raster-ph" x={b.minX + off.x} y={H - b.maxY - off.y} width={b.maxX - b.minX} height={b.maxY - b.minY} />
            ))}
            {job.design?.layers.map((l) => l.paths.map((pa, i) => <path key={l.op + i} d={d(pa)} className={l.op} />))}
            {job.analysis.cuts?.map((pa, i) => <path key={i} d={d(pa)} className="cut" />)}
            <text x={b.minX + off.x} y={H - b.maxY - off.y - 3} className="lbl">
              {(b.minX + off.x).toFixed(1)}, {(b.minY + off.y).toFixed(1)}
            </text>
          </g>
        )}

        {zone && (
          <rect className="zone" x={zone.x} y={H - zone.y - zone.h} width={zone.w} height={zone.h} />
        )}

        {machine.connected && (
          <g className="head" transform={`translate(${headPos.x} ${H - headPos.y})`}>
            <circle r={4} />
            <circle r={1.2} className={machine.spindle > 0 ? 'beam on' : 'beam'} />
          </g>
        )}
      </svg>
      {!job && <div className="bed-empty">Drop an SVG, image or G-code file here</div>}
    </div>
  )
}

// ---------- Import ----------

function ImportDialog({ pending, setPending, onLoad, onCancel }: {
  pending: Pending; setPending: (p: Pending) => void; onLoad: () => void; onCancel: () => void
}) {
  return (
    <div className="modal" onClick={onCancel}>
      <div className="card dialog" onClick={(e) => e.stopPropagation()}>
        {pending.kind === 'svg' ? (
          <>
            <h3>{pending.svg.name}</h3>
            <p className="muted small">{pending.svg.width.toFixed(1)} × {pending.svg.height.toFixed(1)} mm. What should each color do?</p>
            <ul className="colors">
              {pending.svg.colors.map((c) => (
                <li key={c}>
                  <i style={{ background: c }} />
                  <span className="mono grow">{c}</span>
                  <div className="seg">
                    {(['cut', 'engrave', 'skip'] as const).map((op) => (
                      <button key={op} className={pending.ops[c] === op ? 'on' : ''}
                        onClick={() => setPending({ ...pending, ops: { ...pending.ops, [c]: op } })}>
                        {op === 'cut' ? 'Cut' : op === 'engrave' ? 'Engrave' : 'Skip'}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <h3>{pending.file.name}</h3>
            <label>
              Width in mm
              <input type="number" min={5} max={400} value={pending.widthMM} onChange={(e) => setPending({ ...pending, widthMM: +e.target.value })} />
            </label>
            <p className="muted small">
              Height: {((pending.widthMM * pending.img.naturalHeight) / pending.img.naturalWidth).toFixed(1)} mm
            </p>
            <label>
              Darkness threshold
              <input type="range" min={20} max={235} value={pending.threshold} onChange={(e) => setPending({ ...pending, threshold: +e.target.value })} />
            </label>
            <label className="check"><input type="checkbox" checked={pending.dither} onChange={(e) => setPending({ ...pending, dither: e.target.checked })} />Dither (for photos)</label>
            <label className="check"><input type="checkbox" checked={pending.invert} onChange={(e) => setPending({ ...pending, invert: e.target.checked })} />Invert</label>
          </>
        )}
        <div className="btns">
          <button className="ghost" onClick={onCancel}>Cancel</button>
          <button className="primary" onClick={onLoad}>Place on bed</button>
        </div>
      </div>
    </div>
  )
}
