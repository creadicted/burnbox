import { useEffect, useState, type ReactNode } from 'react'
import type { ConfigResponse, Job, MachineState, Op } from '../../lib/api'
import { fmtTime } from '../../lib/format'
import type { Step } from './TopBar'
import type { BurnInfo } from '../../lib/progress'
import { useHold } from '../../lib/useHold'
import { Button, cx, IconCheck, IconDoor, IconFlame, IconHome, IconPlayerPause, IconPlayerPlay, IconPlayerStop, IconPlug, IconSquareDashed, IconWind, ProgressBar } from '../../components'

const CHECK_ICONS: ReactNode[] = [<IconDoor key="d" size={14} />, <IconWind key="w" size={14} />, <IconPlug key="p" size={14} />]

export type RunProps = {
  step: Step; onStep: (s: Step) => void
  cfg: ConfigResponse; machine: MachineState; job: Job | null
  checks: string[]; defaultChecks: boolean; ticked: Record<number, boolean>; onTick: (i: number) => void
  info: BurnInfo; pct: number
  /** Last finished job to report on (null when dismissed). */
  result: { name: string; seconds: number; error?: string; pct: number } | null
  zoneReady: boolean
  canRun: boolean; canMove: boolean; needHome: boolean
  onFrame: () => void; onZone: () => void; onStart: () => void
  onPause: () => void; onResume: () => void; onStop: () => void; onHome: () => void
  onNext: () => void; onAgain: () => void
  onMoreCut: (cut: Op) => void
}

export function RunBar(p: RunProps) {
  const prog = p.machine.program
  const kind = prog?.running ? prog.kind : ''
  const paused = !!prog?.paused
  const allTicked = p.checks.every((_, i) => p.ticked[i])
  const hold = useHold(p.onStart, 800, p.canRun && allTicked && !kind)
  const [, tick] = useState(0)
  useEffect(() => { if (!kind) return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t) }, [kind])
  const [asked, setAsked] = useState<'' | 'yes' | 'no'>('')
  useEffect(() => setAsked(''), [p.result?.name, prog?.startedAt])

  if (kind === 'job') {
    const elapsed = prog ? (Date.now() - new Date(prog.startedAt).getTime()) / 1000 : 0
    const est = p.job?.analysis.estSeconds ?? 0
    return (
      <div className="run prog">
        <div className="pl">
          <span className="pc mono">{p.pct.toFixed(0)}<small>%</small></span>
          <span className="pr">{est ? <><b className="mono">{fmtTime(est - elapsed)}</b> left</> : <b className="mono">{fmtTime(elapsed)}</b>}</span>
        </div>
        <ProgressBar label="Job progress" segments={p.info.segments} />
        <p className="msg"><b>{paused ? 'Paused, laser off, position kept' : p.info.step}</b></p>
        <div className="acts two">
          {paused
            ? <Button size="lg" variant="fire" icon={<IconPlayerPlay size={16} />} onClick={p.onResume}>Resume</Button>
            : <Button size="lg" icon={<IconPlayerPause size={16} />} onClick={p.onPause}>Pause</Button>}
          <Button size="lg" variant="danger" icon={<IconPlayerStop size={16} />} onClick={p.onStop}>Stop</Button>
        </div>
      </div>
    )
  }
  if (kind === 'frame') {
    const f = prog && prog.total ? (prog.acked / prog.total) * 100 : 0
    return (
      <div className="run prog">
        <p className="msg"><b>Framing the outline</b> at {p.cfg.config.frame.power} % power</p>
        <ProgressBar label="Framing" value={p.cfg.config.frameContinuous ? 100 : f} />
        <div className="acts"><Button size="lg" variant="danger" icon={<IconPlayerStop size={16} />} onClick={p.onStop}>Stop framing</Button></div>
      </div>
    )
  }
  if (kind) {
    return (
      <div className="run prog">
        <p className="msg"><b>{prog?.name}</b> running…</p>
        <div className="acts"><Button size="lg" variant="danger" icon={<IconPlayerStop size={16} />} onClick={p.onStop}>Stop</Button></div>
      </div>
    )
  }

  const res = p.result
  if (res && p.job) {
    const hasCut = !!p.job.ops && !!p.job.design?.layers.some((l) => l.op === 'cut') && !p.job.ops.cut.off
    return (
      <div className="run done">
        <p className="msg">
          <b>{res.error ? `Stopped at ${res.pct.toFixed(0)} %` : `Finished in ${fmtTime(res.seconds)}`}</b>
          {res.error && res.error !== 'stopped' && <span className="muted small"> {res.error}</span>}
        </p>
        {p.job.grid && <p className="msg">Click the best square on the bed, then refine around it or save it.</p>}
        {hasCut && asked === '' && (
          <div className="ask">
            <span>Did it cut through?</span>
            <Button size="sm" onClick={() => setAsked('yes')}>Yes</Button>
            <Button size="sm" onClick={() => setAsked('no')}>Not quite</Button>
          </div>
        )}
        {hasCut && asked === 'yes' && <p className="msg ok">Good. Keep these values.</p>}
        {hasCut && asked === 'no' && p.job.ops && (
          <div className="ask">
            <span>One more pass: Cut {p.job.ops.cut.passes}× → {p.job.ops.cut.passes + 1}×</span>
            <Button size="sm" variant="primary" disabled={p.job.ops.cut.passes >= 20} onClick={() => { p.onMoreCut({ ...p.job!.ops!.cut, passes: p.job!.ops!.cut.passes + 1 }); p.onAgain() }}>Apply</Button>
          </div>
        )}
        <div className="acts two">
          <Button size="lg" onClick={p.onNext}>Next file</Button>
          <Button size="lg" variant="fire" icon={<IconFlame size={16} />} onClick={p.onAgain}>Burn again</Button>
        </div>
      </div>
    )
  }

  const blocked = !p.machine.connected ? 'The laser is offline.' : p.job?.problem ? '' : !p.job ? 'Open a file to begin.' : ''
  const home = p.needHome && p.machine.connected && (
    <p className="msg warn">Head position unknown. <Button size="sm" icon={<IconHome size={14} />} onClick={p.onHome}>Home first</Button></p>
  )

  if (p.step === 'place') {
    return (
      <div className="run">
        <p className="steps-hint"><b>1 Place.</b> Drag the job, or type its position, then check where it lands.</p>
        {blocked && <p className="msg">{blocked}</p>}
        <div className="acts"><Button size="lg" variant="primary" disabled={!p.job || !!p.job.problem} icon={<IconSquareDashed size={16} />} onClick={() => p.onStep('frame')}>Next: Frame</Button></div>
      </div>
    )
  }
  if (p.step === 'frame') {
    return (
      <div className="run">
        <p className="steps-hint"><b>2 Frame.</b> Trace the outline with the laser at {p.cfg.config.frame.power} % power to check it sits on the material.</p>
        {home}
        <div className="acts stack">
          {p.zoneReady
            ? <Button size="lg" disabled={!p.canMove} icon={<IconSquareDashed size={16} />} onClick={p.onZone}>Frame zone</Button>
            : <Button size="lg" disabled={!p.canRun} icon={<IconSquareDashed size={16} />} onClick={p.onFrame}>Frame</Button>}
        </div>
        <div className="acts" style={{ marginTop: 8 }}>
          <Button size="lg" variant="ghost" onClick={() => p.onStep('place')}>Back</Button>
          <Button size="lg" variant="primary" disabled={!p.job} icon={<IconFlame size={16} />} onClick={() => p.onStep('burn')}>Next: Burn</Button>
        </div>
      </div>
    )
  }
  return (
    <div className="run">
      <p className="steps-hint"><b>3 Burn.</b> Tick the checks, then hold the button to start.</p>
      <div className="pre" role="group" aria-label="Before you start">
        {p.checks.map((c, i) => (
          <button key={c + i} type="button" className={cx(p.ticked[i] && 'on')} aria-pressed={!!p.ticked[i]} onClick={() => p.onTick(i)}>
            {p.ticked[i] ? <IconCheck size={14} /> : (p.defaultChecks ? CHECK_ICONS[i] : null)}{c}
          </button>
        ))}
      </div>
      {home}
      {blocked && <p className="msg">{blocked}</p>}
      <div className="acts">
        <Button size="lg" variant="ghost" onClick={() => p.onStep('frame')}>Back</Button>
        <button type="button" className="big fire" disabled={!p.canRun || !allTicked} style={{ ['--h' as string]: hold.progress }} {...hold.props}>
          <span><IconFlame size={16} />{allTicked ? 'Hold to start' : 'Tick the checks'}</span>
        </button>
      </div>
    </div>
  )
}
