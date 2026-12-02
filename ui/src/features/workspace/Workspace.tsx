import { useEffect, useState } from 'react'
import { api, type ConfigResponse, type Job, type MachineState, type Zone } from '../../lib/api'
import { fmtLen, machineToBed, prefsOf } from '../../lib/prefs'
import { imageToDesign, loadImage, looksRed, parseSvg, svgToDesign } from '../../lib/importers'
import {
  Banner, Button, Card, Checkbox, CheckList, IconButton, IconSettings, IconSquareDashed, ToolButton,
} from '../../components'
import { Version } from '../version/Version'
import { Bed } from './Bed'
import { CameraCard } from './CameraCard'
import { ImportDialog, type Pending } from './ImportDialog'
import { JobCard } from './JobCard'
import { JobProgress } from './JobProgress'
import { MachineCard } from './MachineCard'
import { MachineStatus } from './MachineStatus'
import { MaterialCard } from './MaterialCard'
import './workspace.css'

type Props = { cfg: ConfigResponse; machine: MachineState; onScreen: (s: 'device' | 'app') => void; onCfg: (c: ConfigResponse) => void }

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
  const unit = prefsOf(cfg.config).lengthUnit

  return (
    <div className="app">
      <header className="top">
        <div className="brand"><span className="dot" />Burnbox</div>
        <MachineStatus m={machine} name={cfg.config.name} watts={cfg.config.laserWatts || 20} />
        <IconButton variant="ghost" size="sm" label="Device settings" icon={<IconSettings size={18} />} onClick={() => onScreen('device')} />
        <span className="grow" />
        <Version />
        <span className="muted small">{cfg.preset.name}</span>
        <Button variant="ghost" size="sm" onClick={() => onScreen('app')}>Settings</Button>
      </header>

      {cfg.warnings.map((w) => <Banner key={w} tone="warn">{w}</Banner>)}
      {machine.alarm && (
        <Banner tone="danger">
          {machine.alarm}
          <span className="grow" />
          <Button size="sm" onClick={() => act(api.home)}>Home</Button>
          <Button size="sm" variant="ghost" onClick={() => act(api.unlock)}>Unlock</Button>
        </Banner>
      )}
      {error && <Banner tone="danger" onClick={() => setError('')}>{error}</Banner>}

      <main className="layout">
        <Card as="nav" className="tools" aria-label="Tools">
          <ToolButton active={tool === 'zone'} title="Zone: drag on the bed to mark an area" icon={<IconSquareDashed size={22} />}
            onClick={() => setTool(tool === 'zone' ? null : 'zone')}>
            Zone
          </ToolButton>
          {tool === 'zone' && (
            <div className="tool-panel">
              {zone ? (
                <>
                  <div className="muted small">{fmtLen(zone.w, unit, 0)} × {fmtLen(zone.h, unit, 0)} at {zone.x.toFixed(0)}, {zone.y.toFixed(0)} mm</div>
                  <Button variant="ghost" size="sm" onClick={() => setZone(null)}>Clear</Button>
                </>
              ) : (
                <div className="muted small">Drag on the bed to place a zone.</div>
              )}
            </div>
          )}
        </Card>

        <Card as="section" className="stage">
          <Bed cfg={cfg} job={job} preview={preview} machine={machine} locked={running}
            tool={tool} zone={zone} onZone={setZone}
            onMove={(p) => act(async () => setJob(await api.setOffset(p)))} onFile={openFile} />
        </Card>

        <aside className="side">
          <JobCard unit={unit} job={job} onFile={openFile} onClear={() => act(async () => { await api.clearJob(); setJob(null) })} disabled={running} />

          <Card className="controls">
            {jobRunning ? (
              <>
                <JobProgress p={prog!} est={job?.analysis.estSeconds ?? 0} />
                <div className="btns">
                  {paused ? (
                    <Button variant="primary" size="lg" onClick={() => act(api.resume)}>Resume</Button>
                  ) : (
                    <Button size="lg" onClick={() => act(api.pause)}>Pause</Button>
                  )}
                  <Button variant="danger" size="lg" onClick={() => act(api.stop)}>Stop</Button>
                </div>
              </>
            ) : confirmStart ? (
              <div className="confirm">
                {checklist.length ? (
                  <>
                    <p><b>Before you start</b></p>
                    <CheckList>
                      {checklist.map((it, i) => (
                        <Checkbox key={i} checked={!!ticked[i]} label={it} onChange={(e) => setTicked({ ...ticked, [i]: e.target.checked })} />
                      ))}
                    </CheckList>
                  </>
                ) : (
                  <p><b>Ready to fire?</b> Lid closed, air assist on, material flat, and someone can reach the power switch or smart plug.</p>
                )}
                <div className="btns">
                  <Button variant="ghost" onClick={() => setConfirmStart(false)}>Cancel</Button>
                  <Button variant="fire" size="lg" disabled={!allTicked} onClick={() => { setConfirmStart(false); act(api.start) }}>Start job</Button>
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
                    Head position unknown. <Button size="sm" onClick={() => act(api.home)}>Home first</Button>
                  </p>
                )}
                <div className="btns">
                  <Button disabled={!canRun} onClick={() => act(api.frame)}>Frame</Button>
                  {tool === 'zone' && zone ? (
                    <Button variant="primary" size="lg" disabled={!canMove} onClick={() => act(() => api.zone(zone))}>Run zone</Button>
                  ) : (
                    <Button variant="fire" size="lg" disabled={!canRun} onClick={() => { setTicked({}); setConfirmStart(true) }}>Start</Button>
                  )}
                </div>
                {running && <Button variant="danger" className="stop-all" onClick={() => act(api.stop)}>Stop {prog?.kind}</Button>}
              </>
            )}
          </Card>

          <MaterialCard key={JSON.stringify(cfg.config.preset)} cfg={cfg} disabled={running} onSaved={onCfg} />
          <MachineCard pos={machineToBed({ x: machine.wpos[0], y: machine.wpos[1] }, cfg.config.origin, cfg.bedWidth, cfg.bedHeight)} m={machine} act={act} disabled={running} />
          <CameraCard cfg={cfg} />
        </aside>
      </main>

      {pending && (
        <ImportDialog pending={pending} setPending={setPending} onLoad={loadPending} onCancel={() => setPending(null)} />
      )}
    </div>
  )
}
