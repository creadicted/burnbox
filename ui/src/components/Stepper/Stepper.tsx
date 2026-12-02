import { IconCheck } from '../icons'
import { cx } from '../cx'
import './Stepper.css'

export interface StepperProps {
  steps: readonly string[]
  /** Index of the active step. */
  current: number
  /** Called when a finished step is clicked, to go back to it. */
  onSelect?: (index: number) => void
}

export function Stepper({ steps, current, onSelect }: StepperProps) {
  return (
    <ol className="bb-steps">
      {steps.map((s, i) => (
        <li key={s} className={cx(i === current && 'on', i < current && 'done')} onClick={() => i < current && onSelect?.(i)}>
          <span>{i < current ? <IconCheck size={14} stroke={3} /> : i + 1}</span>
          {s}
        </li>
      ))}
    </ol>
  )
}
