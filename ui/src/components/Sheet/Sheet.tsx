import { useEffect, type ReactNode } from 'react'
import { cx } from '../cx'
import { IconX } from '../icons'
import { IconButton } from '../IconButton/IconButton'
import './Sheet.css'

export interface SheetProps {
  title: ReactNode
  /** Extra header content between the title and the close button, e.g. tabs. */
  actions?: ReactNode
  onClose: () => void
  wide?: boolean
  /** Uses the whole area, for tools with a large picture such as the camera calibration. */
  full?: boolean
  children: ReactNode
}

/** Full-area sheet over the workspace (machine setup, settings guide). Escape closes it. */
export function Sheet({ title, actions, onClose, wide, full, children }: SheetProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  return (
    <div className={cx('bb-sheet', wide && 'bb-sheet--wide', full && 'bb-sheet--full')} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="bb-sheet__in">
        <div className="bb-sheet__head">
          <h2>{title}</h2>
          <span className="grow" />
          {actions}
          <IconButton variant="ghost" label="Close" icon={<IconX size={18} />} onClick={onClose} />
        </div>
        {children}
      </div>
    </div>
  )
}
