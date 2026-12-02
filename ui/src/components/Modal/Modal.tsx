import { useEffect, type ReactNode } from 'react'
import { Card } from '../Card/Card'
import './Modal.css'

export interface ModalProps {
  title?: ReactNode
  /** Called for Escape and clicks on the backdrop. */
  onClose: () => void
  children: ReactNode
}

export function Modal({ title, onClose, children }: ModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="bb-modal" onClick={onClose}>
      <Card className="bb-modal__dialog" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {title && <h3>{title}</h3>}
        {children}
      </Card>
    </div>
  )
}

/** Right-aligned row for a dialog's buttons. */
export function ModalActions({ children }: { children: ReactNode }) {
  return <div className="bb-modal__actions">{children}</div>
}
