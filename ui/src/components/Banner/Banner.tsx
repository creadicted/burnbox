import type { HTMLAttributes } from 'react'
import { cx } from '../cx'
import './Banner.css'

export interface BannerProps extends HTMLAttributes<HTMLDivElement> {
  tone: 'warn' | 'danger'
}

/** Full-width message strip. Put buttons inside it, after a `<span className="grow" />`, for actions. */
export function Banner({ tone, className, ...rest }: BannerProps) {
  return <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('bb-banner', `bb-banner--${tone}`, className)} {...rest} />
}
