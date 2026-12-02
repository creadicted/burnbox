import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Op } from '../../lib/api'
import type { SpeedUnit } from '../../lib/api'
import { speedFromUnit, speedInput, speedToUnit } from '../../lib/prefs'
import { cx, IconAdjustmentsHorizontal, NumField } from '../../components'
import { level } from '../guide/data'

type Props = {
  name: string; tone: 'laser' | 'engrave' | 'image'; icon: ReactNode
  detail: string // "2 shapes"
  op: Op
  unit: SpeedUnit
  disabled: boolean
  /** Verdict text is only meaningful for 3 mm plywood. */
  showVerdict: boolean
  onChange: (op: Op) => void
  onHelp: () => void
}

/** One operation of the job: summary line, and inline power, speed and passes while editing. */
export function OperationRow({ name, tone, icon, detail, op, unit, disabled, showVerdict, onChange, onHelp }: Props) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(op)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => setDraft(op), [op.power, op.speed, op.passes]) // eslint-disable-line react-hooks/exhaustive-deps
  const lim = speedInput(unit)
  const edit = (p: Partial<Op>) => {
    const next = { ...draft, ...p }
    setDraft(next)
    clearTimeout(timer.current)
    if (next.power >= 0 && next.power <= 100 && next.speed >= 10 && next.speed <= 20000 && next.passes >= 1 && next.passes <= 20) {
      timer.current = setTimeout(() => onChange(next), 450) // apply once typing pauses
    }
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  return (
    <div className={cx('op', open && 'open', op.off && 'off')}>
      <div className="op-head">
        <span className={`opi ${tone}`}>{icon}</span>
        <div className="op-text">
          <div className="t">{name} <span className="muted small">{detail}</span></div>
          <div className="d">{op.off ? 'not used for this material' : `${op.power} % · ${speedToUnit(op.speed, unit)} ${unit} · ${op.passes}×`}</div>
        </div>
        <button type="button" className="editb" disabled={disabled || op.off} aria-expanded={open} onClick={() => setOpen(!open)}>
          <IconAdjustmentsHorizontal size={14} />{open ? 'Done' : 'Edit'}
        </button>
      </div>
      {open && (
        <div className="x">
          <NumField label="P" aria-label="Power" title="Power" unit="%" min={0} max={100} value={draft.power} onChange={(e) => edit({ power: e.target.valueAsNumber })} />
          <NumField label="S" aria-label="Speed" title={`Speed (${unit})`} {...lim} value={speedToUnit(draft.speed, unit)} onChange={(e) => edit({ speed: speedFromUnit(e.target.valueAsNumber, unit) })} />
          <NumField label="×" aria-label="Passes" title="Passes" min={1} max={20} step={1} value={draft.passes} onChange={(e) => edit({ passes: Math.round(e.target.valueAsNumber) })} />
          {showVerdict && Number.isFinite(draft.power + draft.speed + draft.passes) && <div className="ev">Plywood 3 mm: <b>{level(draft.power, draft.speed, draft.passes)}</b></div>}
          <button type="button" className="lnk" onClick={onHelp}>How to choose these values</button>
        </div>
      )}
    </div>
  )
}
