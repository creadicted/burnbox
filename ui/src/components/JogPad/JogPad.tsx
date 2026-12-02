import type { PointerEvent } from 'react'
import { IconArrowDown, IconArrowLeft, IconArrowRight, IconArrowUp, IconHome } from '../icons'
import './JogPad.css'

export interface JogPadProps {
  /** A direction button went down: `dx`/`dy` are -1, 0 or 1 (up is +y). */
  onPress: (dx: number, dy: number) => void
  /** The pressed direction button was released, left, or lost. */
  onRelease: () => void
  onHome: () => void
  disabled?: boolean
  /** Disables only the home button in the middle. */
  homeDisabled?: boolean
}

const dirs = [
  { name: 'back', dx: 0, dy: 1, Icon: IconArrowUp, cls: 'n' },
  { name: 'left', dx: -1, dy: 0, Icon: IconArrowLeft, cls: 'w' },
  { name: 'right', dx: 1, dy: 0, Icon: IconArrowRight, cls: 'e' },
  { name: 'front', dx: 0, dy: -1, Icon: IconArrowDown, cls: 's' },
]

/**
 * Direction pad for moving the laser head. It reports presses and releases, so
 * the caller can do a single step or move for as long as the button is held.
 */
export function JogPad({ onPress, onRelease, onHome, disabled, homeDisabled }: JogPadProps) {
  return (
    <div className="bb-jogpad" role="group" aria-label="Move laser">
      {dirs.map(({ name, dx, dy, Icon, cls }) => {
        const down = (e: PointerEvent<HTMLButtonElement>) => {
          if (e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId) // keep the release even if the pointer drifts off
          onPress(dx, dy)
        }
        return (
          <button key={name} type="button" className={`bb-jogpad__dir bb-jogpad__dir--${cls}`} aria-label={`Move ${name}`} disabled={disabled}
            onPointerDown={down} onPointerUp={onRelease} onPointerCancel={onRelease} onContextMenu={(e) => e.preventDefault()}
            onKeyDown={(e) => { if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onPress(dx, dy) } }}
            onKeyUp={(e) => { if (e.key === 'Enter' || e.key === ' ') onRelease() }}
            onBlur={onRelease}>
            <Icon size={18} />
          </button>
        )
      })}
      <button type="button" className="bb-jogpad__home" aria-label="Home" title="Home" disabled={homeDisabled} onClick={onHome}>
        <IconHome size={18} />
      </button>
    </div>
  )
}
