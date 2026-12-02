import type { HTMLAttributes } from 'react'
import { cx } from '../cx'
import './Form.css'

/**
 * Vertical stack of fields with brighter labels, darker inputs and section
 * headings (`<h3>`). Used for the settings screens, where people read a lot of
 * small print.
 */
export function Form({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx('bb-form', className)} {...rest} />
}
