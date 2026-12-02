import type { ReactNode } from 'react'
import { cx } from '../cx'
import { IconX } from '../icons'
import './Toast.css'

export interface ToastProps {
  tone?: 'info' | 'error'
  onClose?: () => void
  children: ReactNode
}

/** Short message at the top centre of its positioned parent (the canvas). */
export function Toast({ tone = 'info', onClose, children }: ToastProps) {
  return (
    <div className={cx('bb-toast', tone === 'error' && 'bb-toast--error')} role={tone === 'error' ? 'alert' : 'status'}>
      {children}
      {onClose && <button type="button" aria-label="Dismiss" onClick={onClose}><IconX size={14} /></button>}
    </div>
  )
}
