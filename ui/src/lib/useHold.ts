import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

/**
 * Press and hold for `ms` before `onDone` fires, with a 0 to 1 `progress` for a
 * fill. Works with the pointer and with Enter or Space held. Releasing early cancels.
 */
export function useHold(onDone: () => void, ms = 800, enabled = true) {
  const [progress, setProgress] = useState(0)
  const raf = useRef(0)
  const start = useRef(0)
  const done = useRef(onDone)
  useEffect(() => { done.current = onDone })

  const cancel = useCallback(() => {
    cancelAnimationFrame(raf.current)
    start.current = 0
    setProgress(0)
  }, [])
  const begin = useCallback(() => {
    if (!enabled || start.current) return
    start.current = performance.now()
    const tick = () => {
      const p = Math.min(1, (performance.now() - start.current) / ms)
      setProgress(p)
      if (p >= 1) { start.current = 0; setProgress(0); done.current(); return }
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
  }, [enabled, ms])
  useEffect(() => cancel, [cancel])
  useEffect(() => { if (!enabled) cancel() }, [enabled, cancel])

  return {
    progress,
    props: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); begin() } },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
      onKeyDown: (e: KeyboardEvent<HTMLElement>) => { if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); begin() } },
      onKeyUp: (e: KeyboardEvent<HTMLElement>) => { if (e.key === 'Enter' || e.key === ' ') cancel() },
      onBlur: cancel,
    },
  }
}
