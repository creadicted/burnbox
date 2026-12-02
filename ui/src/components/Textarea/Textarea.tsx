import type { TextareaHTMLAttributes } from 'react'
import { cx } from '../cx'
import '../Input/Input.css'

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>

export function Textarea({ className, ...rest }: TextareaProps) {
  return <textarea className={cx('bb-input', className)} {...rest} />
}
