import { useRef, useState } from 'react'
import { NumField, type NumFieldProps } from '../../components'

type Props = Omit<NumFieldProps, 'value' | 'onChange' | 'defaultValue'> & {
  /** Current value in the field's unit. */
  value: number
  digits?: number
  /** Called with the typed number on Enter or when leaving the field. */
  onCommit: (v: number) => void
}

/** Number field that shows the live value, and only applies what was typed on Enter or blur. */
export function CommitField({ value, digits = 1, onCommit, ...rest }: Props) {
  const [text, setTextState] = useState<string | null>(null)
  const typed = useRef<string | null>(null) // read by commit even when Enter and blur fire in one event
  const setText = (v: string | null) => { typed.current = v; setTextState(v) }
  const shown = text ?? (Number.isFinite(value) ? String(Math.round(value * 10 ** digits) / 10 ** digits) : '')
  const commit = () => {
    if (typed.current === null) return
    const v = parseFloat(typed.current)
    setText(null)
    if (Number.isFinite(v)) onCommit(v)
  }
  return (
    <NumField {...rest} step={rest.step ?? 'any'} value={shown}
      onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') { commit(); e.currentTarget.blur() } else if (e.key === 'Escape') { setText(null); e.currentTarget.blur() } }} />
  )
}
