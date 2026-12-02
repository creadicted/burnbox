import type { ReactNode } from 'react'
import { cx } from '../cx'
import './Field.css'

export interface FieldProps {
  label: ReactNode
  /** Small explanation under the control. */
  hint?: ReactNode
  /** Put the label and the control on one line instead of stacking them. */
  inline?: boolean
  children: ReactNode
}

/** Labelled form control: wraps an `Input`, `Select` or `Textarea` in a `<label>`. */
export function Field({ label, hint, inline, children }: FieldProps) {
  return (
    <label className={cx('bb-field', inline && 'bb-field--inline')}>
      <span className="bb-field__label">{label}</span>
      {children}
      {hint && <span className="bb-field__hint">{hint}</span>}
    </label>
  )
}
