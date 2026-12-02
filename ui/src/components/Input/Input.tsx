import type { InputHTMLAttributes } from 'react'
import { cx } from '../cx'
import './Input.css'

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  type?: 'text' | 'number' | 'range' | 'url' | 'search'
}

/** Text, number and range input. For checkboxes and radios use `Checkbox` / `Radio`. */
export function Input({ type = 'text', className, ...rest }: InputProps) {
  return <input type={type} className={cx('bb-input', type === 'range' && 'bb-input--range', className)} {...rest} />
}
