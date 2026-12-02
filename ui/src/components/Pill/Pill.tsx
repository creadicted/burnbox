import type { HTMLAttributes } from 'react'
import { cx } from '../cx'
import './Pill.css'

export interface PillProps extends HTMLAttributes<HTMLSpanElement> {
  /** Colour of the status dot. `run` pulses. */
  tone?: 'off' | 'ok' | 'run' | 'hold' | 'alarm'
}

export function Pill({ tone = 'off', className, children, ...rest }: PillProps) {
  return (
    <span className={cx('bb-pill', `bb-pill--${tone}`, className)} {...rest}>
      <i />
      {children}
    </span>
  )
}
