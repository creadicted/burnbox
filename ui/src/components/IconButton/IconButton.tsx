import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Button, type ButtonSize } from '../Button/Button'
import { cx } from '../cx'
import './IconButton.css'

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Accessible name and tooltip. Required because there is no visible text. */
  label: string
  icon: ReactNode
  /** `overlay` is a translucent round button meant to sit on top of an image. */
  variant?: 'default' | 'ghost' | 'overlay'
  size?: Exclude<ButtonSize, 'lg'>
}

export function IconButton({ label, icon, variant = 'default', size = 'md', className, ...rest }: IconButtonProps) {
  return (
    <Button
      variant={variant === 'default' ? 'default' : 'ghost'}
      size={size}
      className={cx('bb-iconbtn', `bb-iconbtn--${size}`, variant === 'overlay' && 'bb-iconbtn--overlay', className)}
      title={label}
      aria-label={label}
      {...rest}
    >
      {icon}
    </Button>
  )
}
