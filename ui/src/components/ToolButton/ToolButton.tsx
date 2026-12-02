import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cx } from '../cx'
import './ToolButton.css'

export interface ToolButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: ReactNode
  /** The tool is switched on. */
  active?: boolean
}

/** Icon above a short label, for a tool palette. */
export function ToolButton({ icon, active, className, children, ...rest }: ToolButtonProps) {
  return (
    <button type="button" aria-pressed={active} className={cx('bb-tool', active && 'on', className)} {...rest}>
      {icon}
      {children}
    </button>
  )
}
