import type { HTMLAttributes } from 'react'
import { cx } from '../cx'
import './Card.css'

export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** The element to render, for semantics (`nav`, `section`, `aside`). */
  as?: 'div' | 'section' | 'nav' | 'aside'
}

export function Card({ as: Tag = 'div', className, ...rest }: CardProps) {
  return <Tag className={cx('bb-card', className)} {...rest} />
}
