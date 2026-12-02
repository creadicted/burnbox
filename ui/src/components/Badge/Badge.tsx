import type { HTMLAttributes } from 'react'
import { cx } from '../cx'
import './Badge.css'

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  /** `ok` is a positive hint, `new` a solid highlight for freshly found things. */
  tone?: 'neutral' | 'ok' | 'new'
}

export function Badge({ tone = 'neutral', className, ...rest }: BadgeProps) {
  return <span className={cx('bb-badge', `bb-badge--${tone}`, className)} {...rest} />
}
