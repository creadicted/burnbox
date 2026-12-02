import type { SelectHTMLAttributes } from 'react'
import { cx } from '../cx'
import '../Input/Input.css'

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>

/** Native select. Pass `<option>`s as children. */
export function Select({ className, ...rest }: SelectProps) {
  return <select className={cx('bb-input', className)} {...rest} />
}
