import { reconnectLaser } from '../../lib/reconnect'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, type ConfigResponse, type Design, type Job, type MachineState, type Op, type Point, type Zone } from '../../lib/api'
import { imageToDesign, loadImage, looksRed, parseSvg, svgToDesign, type ImageSettings } from '../../lib/importers'
import { fromDesign, toDesign, toSvg, translate as moveObject, type Doc, type DocObject, type DocOp } from '../../lib/doc'
import { burnInfo } from '../../lib/progress'
import { useScheme } from '../../lib/scheme'
import { Banner, Button, IconArrowsMove, IconCamera, IconMaximize, IconTarget, Toast } from '../../components'
import { SettingsSheet, type SettingsTab } from '../settings/SettingsSheet'
import { MaterialSheet } from '../materials/MaterialSheet'
import { DrawingsSheet } from '../drawings/DrawingsSheet'
import { MachineSheet } from '../machine/MachineSheet'
import { SettingsGuide, type GuideTab } from '../guide/SettingsGuide'
import { Bed, type BedView } from './Bed'
import { DrawBar } from './DrawBar'
import { ImportDialog, type Pending } from './ImportDialog'
import { GridPanel } from './GridPanel'
import { Inspector, type Tab } from './Inspector'
import { gridSquares } from '../../lib/inspect'
import { prefsOf } from '../../lib/prefs'
import { MaterialPicker } from './MaterialPicker'
import { RunBar } from './RunBar'
import { StatusBar } from './StatusBar'
import { ToolBar, type Tool } from './ToolBar'
import { TopBar, type Step } from './TopBar'
import { useLaser } from './useLaser'
import { CalibrateModal } from '../calibration/CalibrateModal'
import './workspace.css'

type Props = { cfg: ConfigResponse; machine: MachineState; onCfg: (c: ConfigResponse) => void }

type ImageImport = { img: HTMLImageElement; name: string; opts: ImageSettings }
type HistoryEntry = { offset: Point; design?: Design; preview?: string | null; image?: ImageImport | null }

const DEFAULT_CHECKS = ['Lid closed', 'Air on', 'Plug in reach']
const VIEW_KEY = 'bb-view'
const loadView = (): BedView => {
  try { return { material: true, grid: true, ...JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}'), camera: false } } catch { return { material: true, grid: true, camera: false } }
}
const scaleDesign = (d: Design, k: number): Design => ({ ...d, layers: d.layers.map((l) => ({ ...l, paths: l.paths.map((p) => p.map((q) => ({ x: q.x * k, y: q.y * k }))) })) })

export function Workspace({ cfg, machine, onCfg }: Props) {
  const [scheme, toggleScheme] = useScheme()
  const [job, setJob] = useState<Job | null>(null)
  const [preview, setPreview] = useState<string | null>(() => localStorage.getItem('burnbox.preview'))
  const [pending, setPending] = useState<Pending | null>(null)
  const [toast, setToast] = useState<{ msg: string; error: boolean } | null>(null)
  const [tab, setTab] = useState<Tab>('job')
  const [tool, setTool] = useState<Tool>('select')
  const [view, setViewState] = useState<BedView>(loadView)
  const [zone, setZone] = useState<Zone | null>(null)
  const [sheet, setSheet] = useState<null | 'machine' | 'material' | 'guide' | 'settings' | 'calibrate' | 'drawings'>(!cfg.setUp ? 'machine' : null)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('device')
  const [guideTab, setGuideTab] = useState<GuideTab>('basics')
  const [guideSetting, setGuideSetting] = useState<string | undefined>()
  const [editMat, setEditMat] = useState<string | undefined>()
  const [matOpen, setMatOpen] = useState(false)
  const [ticked, setTicked] = useState<Record<number, boolean>>({})
  const [dismissed, setDismissed] = useState('')
  const [gridPick, setGridPick] = useState<number | null>(null) // the picked square of a test grid, as an index of gridSquares()
  const [zoom, setZoom] = useState(100)
  const [camFallback, setCamFallback] = useState<string | null>(null) // why the calibrated camera picture is not calibrated
  const [fitKey, setFitKey] = useState(0)
  const [doc, setDoc] = useState<Doc | null>(null) // the drawing being edited: set once a shape is drawn or an imported SVG is edited
  const [docSel, setDocSel] = useState<string | null>(null)
  const [docHist, setDocHist] = useState<Doc[]>([])
  const [drawOp, setDrawOp] = useState<DocOp>('cut')
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const full = useRef<Design | null>(null) // the last design uploaded, with raster data
  const image = useRef<ImageImport | null>(null) // what a raster job was made from, to rescale it
  const source = useRef<{ name: string; text: string } | null>(null) // the SVG the job was made from, to save it as a drawing
  const savedId = useRef<string | null>(null) // the stored drawing the bed was opened from or last saved to
  const upload = useRef<Promise<unknown>>(Promise.resolve()) // drawing changes reach the server one after the other
  const input = useRef<HTMLInputElement>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => { api.job().then(setJob).catch(() => {}) }, [])

  const notify = useCallback((msg: string, error = false) => {
    setToast({ msg, error })
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), error ? 7000 : 3500)
  }, [])
  const act = useCallback(async (f: () => Promise<unknown>) => {
    try { await f() } catch (e) { notify((e as Error).message, true) }
  }, [notify])

  const setView = (p: Partial<BedView>) => setViewState((v) => {
    const next = { ...v, ...p }
    try { localStorage.setItem(VIEW_KEY, JSON.stringify({ ...next, camera: false })) } catch { /* private mode */ }
    return next
  })

  // ---- machine state ----
  const prog = machine.program
  const running = !!prog?.running
  const kind = running ? prog!.kind : ''
  const paused = !!prog?.paused
  const laser = useLaser(cfg, machine, act)
  const canMove = laser.canMove
  const canRun = canMove && !!job && !job.problem
  const pct = prog && prog.total ? (prog.acked / prog.total) * 100 : 0
  const moving = running || machine.firing || ['Run', 'Jog', 'Home'].includes(machine.status.split(':')[0])
  const cameraSrc = cfg.config.camera?.device ? '/api/camera/stream' : cfg.config.camera?.url || null

  // Pre-flight ticks stay for the session; a reconnect or another material resets them.
  useEffect(() => { setTicked({}) }, [machine.connected, cfg.config.activePreset])
  const checks = cfg.config.checklist?.enabled && cfg.config.checklist.items.length ? cfg.config.checklist.items : DEFAULT_CHECKS

  // Finished job report, until dismissed.
  const result = useMemo(() => {
    if (!prog || prog.running || prog.kind !== 'job' || !job || prog.startedAt === dismissed) return null
    const end = prog.finishedAt ? new Date(prog.finishedAt).getTime() : Date.now()
    return { name: prog.name, seconds: (end - new Date(prog.startedAt).getTime()) / 1000, error: prog.error, pct: prog.total ? (prog.acked / prog.total) * 100 : 0 }
  }, [prog, job, dismissed])
  const dismiss = useCallback(() => { if (prog) setDismissed(prog.startedAt) }, [prog])

  const burning = kind === 'job'
  const burnFrac = burning ? pct / 100 : result ? (result.error ? result.pct / 100 : 1) : null
  const info = useMemo(() => burnInfo(job, cfg.preset, burnFrac ?? 0), [job, cfg.preset, burnFrac])
  const [userStep, setUserStep] = useState<Step>('place')
  const ready = !!job && !job.problem
  const step: Step = burning || result ? 'burn' : kind === 'frame' ? 'frame' : ready ? userStep : 'place'
  const frozen = step !== 'place'

  // ---- job editing ----
  const pushHistory = (e: HistoryEntry) => setHistory((h) => [...h.slice(-29), e])
  const canResize = !doc && !!job && job.source === 'design' && (!job.design?.raster || !!image.current)

  const moveJob = (p: Point, record = true) => act(async () => {
    if (doc) { editDoc({ ...doc, objects: doc.objects.map((o) => moveObject(o, p.x, p.y)) }); return } // a drawing keeps its shapes at their bed positions
    const before = job?.offset
    const j = await api.setOffset(p)
    if (record && before) pushHistory({ offset: before })
    setJob(j)
  })

  // ---- drawing ----
  // The server burns what the shapes make; the bed shows the shapes themselves.
  const syncDoc = (d: Doc) => {
    upload.current = upload.current.then(() => act(async () => {
      if (!d.objects.length) { await api.clearJob(); setJob(null); return }
      let j = await api.uploadDesign(toDesign(d))
      if (j.offset.x || j.offset.y) j = await api.setOffset({ x: 0, y: 0 })
      setJob(j)
    }))
  }
  const editDoc = (next: Doc, before: Doc | null = doc) => {
    if (before) setDocHist((h) => [...h.slice(-49), before])
    setDoc(next); syncDoc(next)
  }
  /** The drawing to add to: the current one, a new one on an empty bed, or one made from the imported SVG on the bed. */
  const startDoc = (): Doc | null => {
    if (doc) return doc
    if (!job) return { name: 'Drawing', objects: [] }
    const d = full.current ?? job.design
    if (job.source === 'design' && d && !d.raster) return fromDesign(d, job.offset)
    notify('Drawing needs an empty bed or an SVG. Remove this file first.', true)
    return null
  }
  const drawShape = (o: DocObject) => {
    const d = startDoc()
    if (!d) return
    if (!doc) { setHistory([]); full.current = null; image.current = null; resetPreview(); source.current = null; setZone(null); dismiss(); setUserStep('place') } // the drawing takes over from the file, like opening one
    editDoc({ ...d, objects: [...d.objects, o] }, d) // undo goes back to d, an empty drawing or the imported shapes
    setDocSel(o.id)
  }
  const moveObj = (id: string, dx: number, dy: number) => doc && editDoc({ ...doc, objects: doc.objects.map((o) => (o.id === id ? moveObject(o, dx, dy) : o)) })
  const deleteSel = () => {
    if (!doc || !docSel) return
    editDoc({ ...doc, objects: doc.objects.filter((o) => o.id !== docSel) }); setDocSel(null)
  }
  const setShapeOp = (op: DocOp) => {
    setDrawOp(op)
    if (doc && docSel && tool === 'select') editDoc({ ...doc, objects: doc.objects.map((o) => (o.id === docSel ? { ...o, op } : o)) })
  }
  const resetDoc = () => { setDoc(null); setDocSel(null); setDocHist([]) }
  const selObj = doc?.objects.find((o) => o.id === docSel)

  const resetPreview = () => { setPreview(null); localStorage.removeItem('burnbox.preview') }
  const keepPreview = (p: string) => { setPreview(p); try { localStorage.setItem('burnbox.preview', p) } catch { /* too big to keep */ } }

  const resizeJob = (k: number, anchor: Point) => act(async () => {
    if (!job || !job.design || !job.analysis.bounds) return
    const e = job.analysis.extent
    const o = job.offset
    const nOff = { x: anchor.x - k * (anchor.x - o.x), y: anchor.y - k * (anchor.y - o.y) }
    const inBed = (x: number, y: number) => x >= -0.01 && y >= -0.01 && x <= cfg.bedWidth + 0.01 && y <= cfg.bedHeight + 0.01
    if (!e.empty && !(inBed(nOff.x + k * e.minX, nOff.y + k * e.minY) && inBed(nOff.x + k * e.maxX, nOff.y + k * e.maxY))) throw new Error('That size does not fit on the bed')
    const entry: HistoryEntry = { offset: o, design: full.current ?? job.design, preview, image: image.current }
    let next: Job
    if (job.design.raster) {
      const im = image.current!
      const opts = { ...im.opts, widthMM: im.opts.widthMM * k }
      const r = imageToDesign(im.name, im.img, opts, cfg.preset.lineInterval)
      image.current = { ...im, opts }
      full.current = r.design
      keepPreview(r.preview)
      next = await api.uploadDesign(r.design)
    } else {
      const d = scaleDesign(full.current ?? job.design, k)
      full.current = d
      next = await api.uploadDesign(d)
    }
    next = await api.setOffset(nOff)
    pushHistory(entry)
    setJob(next)
  })
  const setWidth = (mm: number) => {
    if (!job) return
    const b = job.analysis.bounds
    const w = b.maxX - b.minX
    if (w > 0) resizeJob(mm / w, { x: b.minX + job.offset.x, y: b.minY + job.offset.y })
  }

  const undo = () => act(async () => {
    if (doc && docHist.length && !running && !frozen) {
      const prev = docHist[docHist.length - 1]
      setDocHist((h) => h.slice(0, -1)); setDoc(prev); setDocSel(null); syncDoc(prev)
      return
    }
    const e = history[history.length - 1]
    if (!e || !job || running || frozen) return
    setHistory((h) => h.slice(0, -1))
    if (e.design) {
      full.current = e.design
      image.current = e.image ?? null
      if (e.preview) keepPreview(e.preview); else if (e.preview === null) resetPreview()
      await api.uploadDesign(e.design)
    }
    setJob(await api.setOffset(e.offset))
  })

  const setOps = (o: { cut?: Op; score?: Op; engrave?: Op }) => act(async () => setJob(await api.setJobOps(o)))

  const clearJob = () => act(async () => {
    await api.clearJob()
    setJob(null); setGridPick(null); setZone(null); setHistory([]); full.current = null; image.current = null; source.current = null; savedId.current = null; resetDoc()
    resetPreview(); dismiss(); setUserStep('place')
  })

  // ---- files ----
  const openFile = async (file: File) => {
    const lower = file.name.toLowerCase()
    try {
      if (lower.endsWith('.svg')) {
        openSvg(file.name, await file.text())
      } else if (/\.(png|jpe?g|webp|bmp|gif)$/.test(lower)) {
        const img = await loadImage(file)
        setPending({ kind: 'image', file, img, widthMM: Math.min(100, cfg.bedWidth - 10), invert: false, threshold: 128, dither: true })
      } else if (/\.(gcode|nc|gc|ngc|txt)$/.test(lower)) {
        setJob(await api.uploadGcode(file.name, await file.text()))
        afterLoad(null)
      } else {
        throw new Error('Use SVG, PNG/JPG or G-code files')
      }
    } catch (e) { notify((e as Error).message, true) }
  }
  const openSvg = (name: string, text: string, drawingId?: string) => {
    const svg = parseSvg(name, text)
    const ops: Record<string, 'cut' | 'engrave' | 'skip'> = {}
    for (const c of svg.colors) ops[c] = looksRed(c) ? 'cut' : 'engrave'
    setPending({ kind: 'svg', svg, text, drawingId, ops })
  }
  const afterLoad = (d: Design | null, imp: ImageImport | null = null) => {
    full.current = d; image.current = imp; source.current = null; savedId.current = null; resetDoc(); setHistory([]); setZone(null); dismiss(); setTab('job'); setUserStep('place')
  }
  const loadPending = async () => {
    if (!pending) return
    await act(async () => {
      if (pending.kind === 'svg') {
        const d = svgToDesign(pending.svg, pending.ops)
        setJob(await api.uploadDesign(d))
        resetPreview(); afterLoad(d)
        source.current = { name: pending.svg.name, text: pending.text }; savedId.current = pending.drawingId ?? null
      } else {
        const opts: ImageSettings = { widthMM: pending.widthMM, invert: pending.invert, threshold: pending.threshold, dither: pending.dither }
        const r = imageToDesign(pending.file.name, pending.img, opts, cfg.preset.lineInterval)
        setJob(await api.uploadDesign(r.design))
        keepPreview(r.preview); afterLoad(r.design, { img: pending.img, name: pending.file.name, opts })
      }
      setPending(null)
    })
  }

  // ---- test grid session ----
  const square = job?.grid && gridPick !== null ? gridSquares(job.grid)[gridPick] ?? null : null
  const refineGrid = () => act(async () => {
    if (!square) return
    const j = await api.refineTestGrid(square.section, square.square)
    setJob(j); setGridPick(null); afterLoad(null)
    notify(`Round ${j.grid?.round} placed next to the last one. Frame it, then hold Start.`)
  })
  const startOverGrid = () => act(async () => {
    if (!job?.grid) return
    const sec = job.grid.sections[0] // a custom test starts again from what it was first built from
    const j = await api.testGrid(job.grid.mode, { x: 10, y: 10 }, true, sec?.customStart ?? sec?.custom, { power: job.grid.labelPower ?? 0, speed: job.grid.labelSpeed ?? 0 })
    setJob(j); setGridPick(null); afterLoad(null)
    notify('A new test grid placed after the last board. Frame it, then hold Start.')
  })
  const saveSquare = () => act(async () => {
    if (!square) return
    const c = square.cell
    await api.savePreset({ ...cfg.preset, [square.mode === 'engrave' ? 'score' : 'cut']: { power: c.power, speed: c.speed, passes: c.passes } })
    onCfg(await api.config())
    notify(`Saved to ${cfg.preset.name}`)
  })

  // ---- run controls ----
  const stop = useCallback(() => {
    api.fireOff().catch(() => {})
    api.stop().catch((e) => notify((e as Error).message, true))
  }, [notify])
  const reconnect = () => act(async () => {
    const r = await reconnectLaser(cfg.config.serialPort, cfg.config.baud || 115200)
    if (r.moved) notify(`Connected to ${r.port}. The saved port ${cfg.config.serialPort} is gone: save the new one in the Machine screen.`)
  })
  const openGuide = (t: GuideTab = 'basics', setting?: string) => { setGuideTab(t); setGuideSetting(setting); setSheet('guide'); setMatOpen(false) }

  const goStep = (s: Step) => { if (running) return; if (result) dismiss(); setUserStep(s) }
  const chooseTool = (t: Tool) => { setTool(t); if (t !== 'select') setDocSel(null); if (t === 'move') setTab('laser') }
  const goTo = (p: Point) => {
    if (!laser.canMove) { notify(!machine.connected ? 'The laser is offline.' : laser.needHome ? 'Home the laser first: its position is unknown.' : 'The laser is busy or in alarm.', true); return }
    laser.goTo(p)
  }

  // ---- keys ----
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e) => {
    if (e.key === 'Escape') {
      if (running || machine.firing) { e.preventDefault(); stop() } else if (matOpen) setMatOpen(false)
      else setDocSel(null)
      return
    }
    const t = e.target as HTMLElement | null
    if (t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))) return
    if (e.metaKey || e.altKey) return
    if ((e.key === 'Delete' || e.key === 'Backspace') && doc && docSel && !running && !frozen && !sheet && !pending) { e.preventDefault(); deleteSel(); return }
    if ((e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return }
    if (e.ctrlKey || sheet || pending) return
    const k = e.key.toLowerCase()
    const map: Record<string, () => void> = {
      v: () => chooseTool('select'), h: () => chooseTool('pan'), m: () => chooseTool('measure'), z: () => chooseTool('zone'), i: () => chooseTool('inspect'),
      j: () => chooseTool('move'), r: () => chooseTool('rect'), e: () => chooseTool('ellipse'), l: () => chooseTool('line'), w: () => setView({ material: !view.material }), g: () => setView({ grid: !view.grid }),
      o: () => input.current?.click(), d: () => setSheet('drawings'),
      c: () => { if (cameraSrc) setView({ camera: !view.camera }) },
    }
    if (map[k]) { e.preventDefault(); map[k]() }
  }
  useEffect(() => {
    const f = (e: KeyboardEvent) => keys.current(e)
    window.addEventListener('keydown', f, true)
    return () => window.removeEventListener('keydown', f, true)
  }, [])

  const head = laser.pos
  return (
    <div className="app">
      <TopBar cfg={cfg} machine={machine} step={step} stepsEnabled={ready && !running} onStep={goStep} scheme={scheme} moving={moving} pct={pct}
        onMaterial={() => setMatOpen((o) => !o)} onEditMaterial={() => { setMatOpen(false); setEditMat(undefined); setSheet('material') }} onMachine={() => { setMatOpen(false); setSheet('machine') }} onGuide={() => openGuide()}
        onScheme={toggleScheme} onStop={stop} onReconnect={reconnect} />
      {cfg.warnings.map((w) => <Banner key={w} tone="warn">{w}</Banner>)}
      {machine.alarm && (
        <Banner tone="danger">
          {machine.alarm}
          <span className="grow" />
          <Button size="sm" onClick={() => act(api.home)}>Home</Button>
          <Button size="sm" variant="ghost" onClick={() => act(api.unlock)}>Unlock</Button>
        </Banner>
      )}
      {!machine.connected && cfg.setUp && machine.message && <Banner tone="warn">{machine.message}</Banner>}

      <main className="main">
        <section className="stage">
          <Bed cfg={cfg} job={job} preview={preview} machine={machine} pickedCell={square ? gridPick : null} onPickCell={setGridPick} locked={running} frozen={frozen} tool={tool} view={view}
            burn={burnFrac !== null ? info.burn : null} zone={zone} onZone={setZone} canResize={canResize}
            doc={doc ? { objects: doc.objects, selected: docSel, op: drawOp } : undefined} onSelectObj={setDocSel} onDraw={drawShape} onMoveObj={moveObj}
            fitKey={fitKey} onZoom={setZoom} onGoTo={goTo} cameraSrc={cameraSrc} camFallback={camFallback} onCamFallback={setCamFallback}
            onMove={(p) => moveJob(p)} onResize={resizeJob} onFile={openFile} />
          <ToolBar tool={tool} onTool={chooseTool}
            camera={view.camera} cameraAvailable={!!cameraSrc} onCamera={() => setView({ camera: !view.camera })}
            material={view.material} onMaterial={() => setView({ material: !view.material })}
            grid={view.grid} onGrid={() => setView({ grid: !view.grid })}
            onOpen={() => input.current?.click()} onDrawings={() => setSheet('drawings')} drawLocked={running || frozen} canUndo={(history.length > 0 || docHist.length > 0) && !running && !frozen} onUndo={undo} />
          {!frozen && !running && (['rect', 'ellipse', 'line'].includes(tool) || !!selObj) && (
            <DrawBar op={selObj && tool === 'select' ? selObj.op : drawOp} onOp={setShapeOp} canDelete={!!selObj} onDelete={deleteSel} />
          )}
          <div className="zoom">
            <span className="chip static mono" title="Zoom (mouse wheel)">{zoom} %</span>
            <button type="button" className="chip" onClick={() => setFitKey((k) => k + 1)}><IconMaximize size={14} />Fit bed</button>
            {view.camera && cameraSrc && (
              <>
                {cfg.config.camera?.calibration && (
                  <button type="button" className={`chip ${view.raw ? '' : camFallback ? 'bad' : 'on'}`} aria-pressed={!view.raw} onClick={() => setView({ raw: !view.raw })}
                    title={view.raw ? 'Showing the raw camera picture. Click to show it adjusted to the bed.' : camFallback ? `The calibration could not be applied: ${camFallback}. Showing the raw picture.` : 'Showing the calibrated picture. Click to show the raw camera picture.'}>
                    <IconCamera size={14} />{view.raw ? 'Raw picture' : camFallback ? 'Raw (not calibrated)' : 'Calibrated'}
                  </button>
                )}
                <button type="button" className="chip" onClick={() => setSheet('calibrate')}><IconTarget size={14} />{cfg.config.camera?.calibrations?.length ? 'Calibration' : 'Calibrate'}</button>
              </>
            )}
          </div>
          <button type="button" className="pos" onClick={() => setTab('laser')} title="Laser position. Click to move the laser.">
            <i className={`dot${machine.connected ? '' : ' is-off'}${running || machine.firing ? ' is-run' : ''}${paused ? ' is-hold' : ''}`} />
            <span className="mono">X {head.x.toFixed(1)} Y {head.y.toFixed(1)}</span>
            <IconArrowsMove size={16} className="muted" />
          </button>
          {toast && <Toast tone={toast.error ? 'error' : 'info'} onClose={() => setToast(null)}>{toast.msg}</Toast>}
          {matOpen && (
            <MaterialPicker cfg={cfg} disabled={running} onClose={() => setMatOpen(false)} onCfg={onCfg} onNotify={notify}
              onEdit={(n) => { setMatOpen(false); setEditMat(n); setSheet('material') }} onGuide={() => openGuide('basics')} onGrid={() => openGuide('grid')} />
          )}
        </section>

        <Inspector cfg={cfg} machine={machine} job={job} preview={preview} tab={tab} onTab={setTab} running={running || frozen} canResize={canResize}
          laser={laser} act={act} onOpen={() => input.current?.click()} onClear={clearJob}
          onMove={(p) => moveJob(p)} onWidth={setWidth} onOps={setOps} onGuide={() => openGuide('basics', 'Power')}
          gridPanel={job?.grid ? <GridPanel grid={job.grid} square={square} unit={prefsOf(cfg.config).speedUnit} material={cfg.preset.name} busy={running} onRefine={refineGrid} onSave={saveSquare} onStartOver={startOverGrid} /> : undefined}>
          <RunBar step={step} onStep={goStep} cfg={cfg} machine={machine} job={job} checks={checks} defaultChecks={checks === DEFAULT_CHECKS} ticked={ticked} onTick={(i) => setTicked((t) => ({ ...t, [i]: !t[i] }))}
            info={info} pct={pct} result={result} zoneReady={tool === 'zone' && !!zone} canRun={canRun} canMove={canMove} needHome={laser.needHome}
            onFrame={() => act(api.frame)} onZone={() => zone && act(() => api.zone(zone))} onStart={() => act(api.start)}
            onPause={() => act(api.pause)} onResume={() => act(api.resume)} onStop={stop} onHome={() => act(api.home)}
            onNext={() => { clearJob(); setTimeout(() => input.current?.click(), 50) }} onAgain={dismiss} onMoreCut={(c) => setOps({ cut: c })} />
        </Inspector>
      </main>

      <StatusBar cfg={cfg} machine={machine} />

      <input ref={input} type="file" hidden accept=".svg,.png,.jpg,.jpeg,.webp,.bmp,.gif,.gcode,.nc,.gc,.ngc"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) openFile(f); e.target.value = '' }} />

      {sheet === 'machine' && (
        <MachineSheet cfg={cfg} machine={machine} firstRun={!cfg.setUp} onClose={() => setSheet(null)} onSaved={onCfg}
          onSettings={(k) => { setSettingsTab(k); setSheet('settings') }} onCalibrate={() => setSheet('calibrate')} onNotify={notify} />
      )}
      {sheet === 'drawings' && (
        <DrawingsSheet current={(() => {
            const text = doc ? toSvg(doc) : source.current?.text
            return text ? { name: doc?.name ?? source.current!.name, text, id: savedId.current ?? undefined } : null
          })()} onClose={() => setSheet(null)} onNotify={notify}
          onSaved={(d) => { savedId.current = d.id }}
          onOpen={(name, text, id) => { setSheet(null); act(async () => openSvg(name, text, id)) }} />
      )}
      {sheet === 'material' && (
        <MaterialSheet cfg={cfg} initial={editMat} running={running} onClose={() => setSheet(null)} onSaved={onCfg} onNotify={notify} />
      )}
      {sheet === 'settings' && (
        <SettingsSheet cfg={cfg} machine={machine} initialTab={settingsTab} onClose={() => setSheet(null)} onCalibrate={() => setSheet('calibrate')} onSaved={onCfg} onNotify={(m) => notify(m)} />
      )}
      {sheet === 'calibrate' && (
        <CalibrateModal cfg={cfg} machine={machine} laser={laser} act={act} moving={moving} onStop={stop} onClose={() => setSheet(null)} onSaved={onCfg} onNotify={notify} />
      )}
      {sheet === 'guide' && (
        <SettingsGuide cfg={cfg} machine={machine} job={job} initialTab={guideTab} initialSetting={guideSetting} onClose={() => setSheet(null)} onCfg={onCfg}
          onJob={(j) => { setJob(j); afterLoad(null); resetPreview(); setTab('job') }} onNotify={(m) => notify(m)} />
      )}
      {pending && <ImportDialog pending={pending} setPending={setPending} onLoad={loadPending} onCancel={() => setPending(null)} />}
    </div>
  )
}
