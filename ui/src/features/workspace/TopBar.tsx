import type { ReactNode } from 'react'
import type { ConfigResponse, MachineState, Preset } from '../../lib/api'
import type { Scheme } from '../../lib/scheme'
import { cx, IconBook, IconChevronDown, IconFlame, IconMoon, IconOctagon, IconPencil, IconSun, IconTarget, IconSquareDashed, IconRefresh } from '../../components'

export type Step = 'place' | 'frame' | 'burn'

const STEPS: { id: Step; label: string; icon: ReactNode }[] = [
  { id: 'place', label: 'Place', icon: <IconTarget size={14} /> },
  { id: 'frame', label: 'Frame', icon: <IconSquareDashed size={14} /> },
  { id: 'burn', label: 'Burn', icon: <IconFlame size={14} /> },
]

type Props = {
  cfg: ConfigResponse; machine: MachineState; step: Step; stepsEnabled: boolean; onStep: (s: Step) => void; scheme: Scheme
  moving: boolean; pct: number
  onMaterial: () => void; onEditMaterial: () => void; onMachine: () => void; onGuide: () => void; onScheme: () => void
  onStop: () => void; onReconnect: () => void
}

export function TopBar({ cfg, machine, step, stepsEnabled, onStep, scheme, moving, pct, onMaterial, onEditMaterial, onMachine, onGuide, onScheme, onStop, onReconnect }: Props) {
  const prog = machine.program
  const paused = !!prog?.paused
  const alarm = !!machine.alarm
  let tone = 'ok'
  let label = machine.status === 'Disconnected' ? 'Offline' : machine.status.split(':')[0]
  if (!machine.connected) { tone = 'off'; label = 'Offline' }
  else if (alarm) { tone = 'alarm'; label = 'Alarm' }
  else if (paused) { tone = 'hold'; label = 'Paused' }
  else if (prog?.running && prog.kind === 'job') { tone = 'run'; label = `Burning ${pct.toFixed(0)} %` }
  else if (prog?.running && prog.kind === 'frame') { tone = 'run'; label = 'Framing' }
  else if (machine.status === 'Run' || machine.status === 'Jog' || machine.status === 'Home') { tone = 'run'; label = machine.status === 'Home' ? 'Homing' : 'Moving' }
  const name = cfg.config.name || (machine.port === 'simulator' ? 'Simulator' : machine.port) || 'No laser'
  const mat: Preset = cfg.preset
  return (
    <header className="topbar">
      <div className="logo">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="var(--laser)" /><path d="M12 5v9" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" /><circle cx="12" cy="18" r="1.5" fill="#fff" /></svg>
        <span className="hide-s">Burnbox</span>
      </div>
      <ol className="steps" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s.id} aria-current={step === s.id ? 'step' : undefined} className={cx(step === s.id && 'on', STEPS.findIndex((x) => x.id === step) > i && 'did')}>
            {i > 0 && <i />}
            <button type="button" disabled={s.id !== 'place' && !stepsEnabled && step !== s.id} onClick={() => onStep(s.id)}>{s.icon}{s.label}</button>
          </li>
        ))}
      </ol>
      <span className="grow" />
      <button type="button" className="chip" onClick={onMaterial} aria-haspopup="dialog" title="Material">
        <span className="swatch" style={{ background: mat.color || 'var(--plywood)' }} />
        <b>{mat.name}</b><IconChevronDown size={14} className="dn" />
      </button>
      <button type="button" className="iconbtn" aria-label="Edit materials" title="Edit materials" onClick={onEditMaterial}><IconPencil size={18} /></button>
      <button type="button" className="chip" onClick={onMachine} title="Machine">
        <i className={cx('dot', tone === 'run' && 'is-run', tone === 'hold' && 'is-hold', tone === 'off' && 'is-off', tone === 'alarm' && 'is-alarm')} />
        <b>{label}</b><span className="m hide-s">{name}</span><IconChevronDown size={14} className="dn" />
      </button>
      {!machine.connected && cfg.setUp && (
        <button type="button" className="chip hide-s" onClick={onReconnect}><IconRefresh size={14} />Reconnect</button>
      )}
      <button type="button" className="iconbtn" aria-label="Settings guide" title="Settings guide" onClick={onGuide}><IconBook size={18} /></button>
      <button type="button" className="iconbtn" aria-label={scheme === 'day' ? 'Night scheme' : 'Workshop scheme'} title={scheme === 'day' ? 'Night scheme' : 'Workshop scheme'} onClick={onScheme}>
        {scheme === 'day' ? <IconMoon size={18} /> : <IconSun size={18} />}
      </button>
      {moving && <button type="button" className="estop" onClick={onStop} title="Stop (Esc)"><IconOctagon size={18} />Stop</button>}
    </header>
  )
}
