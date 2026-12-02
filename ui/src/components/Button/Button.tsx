import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cx } from '../cx'
import './Button.css'

export type ButtonVariant = 'default' | 'primary' | 'fire' | 'danger' | 'ghost'
export type ButtonSize = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** `fire` starts the laser, `danger` stops it; keep them for those actions. */
  variant?: ButtonVariant
  /** `lg` also grows to fill a flex row, for the main action of a card. */
  size?: ButtonSize
  /** Icon shown before the label. */
  icon?: ReactNode
}

export function Button({ variant = 'default', size = 'md', icon, className, type = 'button', children, ...rest }: ButtonProps) {
  return (
    <button type={type} className={cx('bb-btn', `bb-btn--${variant}`, `bb-btn--${size}`, className)} {...rest}>
      {icon}
      {children}
    </button>
  )
}
