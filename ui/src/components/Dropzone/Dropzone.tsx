import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cx } from '../cx'
import './Dropzone.css'

export interface DropzoneProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title'> {
  title: ReactNode
  description?: ReactNode
}

/** Big dashed button for picking a file. The caller opens the file dialog from `onClick`. */
export function Dropzone({ title, description, className, ...rest }: DropzoneProps) {
  return (
    <button type="button" className={cx('bb-dropzone', className)} {...rest}>
      <b>{title}</b>
      {description && <span className="muted small">{description}</span>}
    </button>
  )
}
