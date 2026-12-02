import type { DetailsHTMLAttributes, ReactNode } from 'react'
import { cx } from '../cx'
import '../Card/Card.css'
import './Collapsible.css'

export interface CollapsibleProps extends Omit<DetailsHTMLAttributes<HTMLDetailsElement>, 'title'> {
  title: ReactNode
  /** Muted text next to the title, visible while collapsed. */
  meta?: ReactNode
}

export function Collapsible({ title, meta, className, children, ...rest }: CollapsibleProps) {
  return (
    <details className={cx('bb-card', 'bb-collapsible', className)} {...rest}>
      <summary><b>{title}</b>{meta && <span className="muted small">{meta}</span>}</summary>
      {children}
    </details>
  )
}
