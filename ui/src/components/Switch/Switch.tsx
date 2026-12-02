import type { InputHTMLAttributes, ReactNode } from 'react'
import { cx } from '../cx'
import './Switch.css'

export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'role'> {
  label: ReactNode
}

/** On/off toggle for a setting that takes effect immediately. */
export function Switch({ label, className, ...rest }: SwitchProps) {
  return (
    <label className={cx('bb-switch', className)}>
      <input type="checkbox" role="switch" {...rest} />
      <span className="bb-switch__track" />
      {label}
    </label>
  )
}
