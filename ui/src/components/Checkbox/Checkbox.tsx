import type { InputHTMLAttributes, ReactNode } from 'react'
import { cx } from '../cx'
import './Checkbox.css'

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode
  /** Small explanation, indented under the label. */
  hint?: ReactNode
}

export function Checkbox({ label, hint, className, ...rest }: CheckboxProps) {
  return (
    <div className={cx('bb-check', className)}>
      <label>
        <input type="checkbox" {...rest} />
        {label}
      </label>
      {hint && <p className="bb-check__hint">{hint}</p>}
    </div>
  )
}
