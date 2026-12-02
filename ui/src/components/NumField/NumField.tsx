import type { InputHTMLAttributes } from 'react'
import { cx } from '../cx'
import '../Field/Field.css'

export interface NumFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  /** Short label on the left inside the box, usually a letter (X, Y, W, H, S). */
  label?: string
  /** Unit on the right, in muted grey. */
  unit?: string
  /** Accessible name when there is no visible `label`. */
  name?: string
  size?: 'md' | 'lg'
}

/** Number input in the Burnbox style: label on the left, value in mono, unit on the right. */
export function NumField({ label, unit, size = 'md', className, ...rest }: NumFieldProps) {
  return (
    <label className={cx('bb-numfield', size === 'lg' && 'bb-numfield--lg', className)}>
      {label && <span>{label}</span>}
      <input type="number" aria-label={rest['aria-label'] ?? label} {...rest} />
      {unit && <em>{unit}</em>}
    </label>
  )
}
