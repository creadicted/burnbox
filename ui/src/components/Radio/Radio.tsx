import type { InputHTMLAttributes, ReactNode } from 'react'
import { cx } from '../cx'
import '../Checkbox/Checkbox.css'

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: ReactNode
}

/** One option of a group; give the options of a group the same `name`. */
export function Radio({ label, className, ...rest }: RadioProps) {
  return (
    <div className={cx('bb-check', className)}>
      <label>
        <input type="radio" {...rest} />
        {label}
      </label>
    </div>
  )
}
