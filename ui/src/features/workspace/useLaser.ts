import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type ConfigResponse, type MachineState, type Point } from '../../lib/api'
import { machineToBed } from '../../lib/prefs'

const MAX_SAVED = 4
export const MAX_FIRE = 10 // percent, the server enforces the same cap
const KEY = 'burnbox.move'

type Saved = { step: number; feed: number; continuous: boolean; fire: number; positions: Point[] }
const DEFAULTS: Saved = { step: 10, feed: 3000, continuous: false, fire: 1, positions: [] }
const load = (): Saved => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return DEFAULTS }
}
const same = (a: Point, b: Point) => Math.abs(a.x - b.x) < 0.05 && Math.abs(a.y - b.y) < 0.05

export type Laser = ReturnType<typeof useLaser>

/**
 * Everything about moving the laser by hand: jog (step or continuous), go to,
 * saved positions and the low-power fire. Lives in Workspace so Alt + arrow
 * keys work whichever inspector tab is open.
 */
export function useLaser(cfg: ConfigResponse, m: MachineState, act: (f: () => Promise<unknown>) => void) {
  const [s, setS] = useState(load)
  const update = (p: Partial<Saved>) => setS((cur) => {
    const next = { ...cur, ...p }
    try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private mode */ }
    return next
  })

  const pos = machineToBed({ x: m.wpos[0], y: m.wpos[1] }, cfg.config.origin, cfg.bedWidth, cfg.bedHeight)
  const prog = m.program
  const jogging = !!prog?.running && prog.kind === 'jog'
  const busy = !!prog?.running && prog.kind !== 'jog'
  const alarm = m.status.startsWith('Alarm')
  const needHome = m.connected && !m.homed && m.settings?.$22 === '1'
  const canMove = m.connected && !busy && !alarm && !needHome
  const canFire = m.connected && !busy && !alarm

  // A click is one step; with continuous jog the head moves while the button is held.
  const holding = useRef(false)
  const stop = useCallback(() => {
    if (!holding.current) return
    holding.current = false
    api.jogCancel().catch(() => {})
  }, [])
  const press = (dx: number, dy: number) => {
    if (s.continuous) {
      holding.current = true
      act(async () => {
        await api.jog({ dx, dy, feed: s.feed, continuous: true })
        if (!holding.current) api.jogCancel().catch(() => {}) // released before the move had started
      })
    } else if (!jogging) {
      act(() => api.jog({ dx: dx * s.step, dy: dy * s.step, feed: s.feed }))
    }
  }
  const goTo = (p: Point) => act(() => api.jog({ x: p.x, y: p.y, feed: s.feed }))
  const savePos = () => {
    const p = { x: Math.round(pos.x * 10) / 10, y: Math.round(pos.y * 10) / 10 }
    if (s.positions.some((q) => same(q, p))) return
    update({ positions: [...s.positions, p].slice(-MAX_SAVED) })
  }

  // Alt + arrow keys jog from anywhere (plain arrows nudge the job on the bed).
  const keys = useRef({ canMove, press, stop })
  useEffect(() => { keys.current = { canMove, press, stop } })
  useEffect(() => {
    const dirOf = (k: string) => ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, number[]>)[k]
    const mine = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      return e.altKey && !(t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)))
    }
    const down = (e: KeyboardEvent) => {
      const d = dirOf(e.key)
      if (!d || !mine(e) || !keys.current.canMove) return
      e.preventDefault()
      if (!e.repeat) keys.current.press(d[0], d[1])
    }
    const up = (e: KeyboardEvent) => { if (dirOf(e.key)) keys.current.stop() }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); keys.current.stop() }
  }, [])

  // Fire only while the button is held; the server switches the laser off by itself
  // if the calls stop coming (closed tab, lost connection).
  const fireTimer = useRef<ReturnType<typeof setInterval>>(undefined)
  const firing = useRef(false)
  const fireEnd = useCallback(() => {
    if (!firing.current) return
    firing.current = false
    clearInterval(fireTimer.current)
    api.fireOff().catch(() => {})
  }, [])
  const fireStart = () => {
    firing.current = true
    const send = () => api.fire(s.fire).catch((e) => { fireEnd(); act(() => Promise.reject(e)) })
    act(async () => {
      await send()
      if (!firing.current) api.fireOff().catch(() => {}) // released before the laser came on
    })
    fireTimer.current = setInterval(send, 1000)
  }
  useEffect(() => () => fireEnd(), [fireEnd])

  return { s, update, pos, canMove, canFire, busy, needHome, press, stop, goTo, savePos, fireStart, fireEnd }
}
