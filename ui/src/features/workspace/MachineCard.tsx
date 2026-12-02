import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type ConfigResponse, type MachineState, type Point } from '../../lib/api'
import { machineToBed, prefsOf, speedFromUnit, speedInput, speedToUnit } from '../../lib/prefs'
import { Button, Card, Field, IconButton, IconFlame, IconLockOpen, IconMapPin, IconPlus, IconX, Input, JogPad, Segmented, Switch } from '../../components'

const STEPS = [0.1, 1, 10, 50].map((v) => ({ value: v, label: String(v) }))
const MAX_SAVED = 8
const MAX_FIRE = 10 // percent, the server enforces the same cap
const KEY = 'burnbox.move'

type Saved = { step: number; feed: number; continuous: boolean; fire: number; positions: Point[] }
const load = (): Saved => {
  try { return { step: 10, feed: 3000, continuous: false, fire: 1, positions: [], ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } }
  catch { return { step: 10, feed: 3000, continuous: false, fire: 1, positions: [] } }
}

const same = (a: Point, b: Point) => Math.abs(a.x - b.x) < 0.05 && Math.abs(a.y - b.y) < 0.05
const fmt = (n: number) => String(Math.round(n * 10) / 10)

type Props = { cfg: ConfigResponse; m: MachineState; act: (f: () => Promise<unknown>) => void }

/** Move panel: jog pad, go to a position, saved positions and a low-power fire button for focusing. */
export function MachineCard({ cfg, m, act }: Props) {
  const [s, setS] = useState(load)
  const [gx, setGx] = useState('')
  const [gy, setGy] = useState('')
  const update = (p: Partial<Saved>) => setS((cur) => {
    const next = { ...cur, ...p }
    try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private mode */ }
    return next
  })

  const prefs = prefsOf(cfg.config)
  const pos = machineToBed({ x: m.wpos[0], y: m.wpos[1] }, cfg.config.origin, cfg.bedWidth, cfg.bedHeight)
  const prog = m.program
  const jogging = !!prog?.running && prog.kind === 'jog'
  const busy = !!prog?.running && prog.kind !== 'jog'
  const alarm = m.status.startsWith('Alarm')
  const needHome = m.connected && !m.homed && m.settings?.$22 === '1'
  const canMove = m.connected && !busy && !alarm && !needHome
  const canFire = m.connected && !busy && !alarm

  // Moving: a click is one step; with continuous jog the head moves while the button is held.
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

  // Alt + arrow keys jog too (plain arrows nudge the job on the bed).
  const keys = useRef({ canMove, press, stop })
  useEffect(() => { keys.current = { canMove, press, stop } })
  useEffect(() => {
    const dirOf = (k: string) => ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] })[k]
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

  const goTo = (p: Point) => act(() => api.jog({ x: p.x, y: p.y, feed: s.feed }))
  const gxn = parseFloat(gx), gyn = parseFloat(gy)
  const goValid = Number.isFinite(gxn) && Number.isFinite(gyn) && gxn >= 0 && gyn >= 0 && gxn <= cfg.bedWidth && gyn <= cfg.bedHeight
  const savePos = () => {
    const p = { x: Math.round(pos.x * 10) / 10, y: Math.round(pos.y * 10) / 10 }
    if (s.positions.some((q) => same(q, p))) return
    update({ positions: [...s.positions, p].slice(-MAX_SAVED) })
  }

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

  const unit = prefs.speedUnit
  const lim = speedInput(unit)

  return (
    <Card className="move">
      <div className="move-head">
        <div className="move-pos" aria-label="Laser position">
          <span><i>X</i>{pos.x.toFixed(1)}</span>
          <span><i>Y</i>{pos.y.toFixed(1)}</span>
        </div>
        <span className="grow" />
        <IconButton variant="ghost" size="sm" label="Unlock" icon={<IconLockOpen size={18} />} disabled={!m.connected} onClick={() => act(api.unlock)} />
      </div>

      <div className="move-jog">
        <JogPad disabled={!canMove} homeDisabled={!m.connected || busy} onPress={press} onRelease={stop} onHome={() => act(api.home)} />
        <div className="move-opts">
          <div>
            <div className="move-label">Distance <span className="muted">mm</span></div>
            <Segmented aria-label="Jog distance" options={STEPS} value={s.step} onChange={(v) => update({ step: v })} />
          </div>
          <Field label={`Speed (${unit})`}>
            <Input key={unit} type="number" min={lim.min} max={lim.max} step={lim.step} defaultValue={speedToUnit(s.feed, unit)}
              onChange={(e) => {
                const v = speedFromUnit(parseFloat(e.target.value), unit)
                if (Number.isFinite(v) && v >= 10 && v <= 20000) update({ feed: Math.round(v) })
              }} />
          </Field>
          <Switch label="Continuous" checked={s.continuous} onChange={(e) => update({ continuous: e.target.checked })} />
        </div>
      </div>
      <p className="hint small">Hold Alt and press the arrow keys to move the laser.</p>

      <form className="move-go" onSubmit={(e) => { e.preventDefault(); if (goValid && canMove) goTo({ x: gxn, y: gyn }) }}>
        <span className="move-label">Go to</span>
        <Field label="X" inline><Input type="number" step={1} min={0} max={cfg.bedWidth} value={gx} placeholder={fmt(pos.x)} onChange={(e) => setGx(e.target.value)} /></Field>
        <Field label="Y" inline><Input type="number" step={1} min={0} max={cfg.bedHeight} value={gy} placeholder={fmt(pos.y)} onChange={(e) => setGy(e.target.value)} /></Field>
        <Button type="submit" disabled={!goValid || !canMove}>Go</Button>
      </form>

      <div className="move-saved">
        {s.positions.map((p) => (
          <span key={`${p.x},${p.y}`} className="chip">
            <button type="button" disabled={!canMove} title="Move here" onClick={() => goTo(p)}><IconMapPin size={14} />{fmt(p.x)}, {fmt(p.y)}</button>
            <button type="button" className="chip-x" aria-label={`Remove ${fmt(p.x)}, ${fmt(p.y)}`} onClick={() => update({ positions: s.positions.filter((q) => q !== p) })}><IconX size={12} /></button>
          </span>
        ))}
        <Button variant="ghost" size="sm" disabled={!m.connected} onClick={savePos}><IconPlus size={14} />Save position</Button>
      </div>

      <div className="move-fire">
        <Field label="Power" inline>
          <Input type="number" min={0.5} max={MAX_FIRE} step={0.5} value={s.fire} title="Percent of full power"
            onChange={(e) => { const v = parseFloat(e.target.value); if (v > 0) update({ fire: Math.min(v, MAX_FIRE) }) }} />
        </Field>
        <Button variant={m.firing ? 'fire' : 'default'} className="fire-btn" disabled={!canFire}
          onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); fireStart() } }}
          onPointerUp={fireEnd} onPointerCancel={fireEnd} onBlur={fireEnd} onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => { if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); fireStart() } }}
          onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') fireEnd() }}>
          <IconFlame size={18} />{m.firing ? 'Firing…' : 'Hold to fire'}
        </Button>
      </div>
      <p className="hint small">Fire is for focusing and positioning at low power. Wear eye protection.</p>
    </Card>
  )
}
