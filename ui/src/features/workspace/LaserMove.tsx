import { api, type ConfigResponse, type MachineState } from '../../lib/api'
import { prefsOf, speedFromUnit, speedInput, speedToUnit } from '../../lib/prefs'
import { JogPad, NumField, Segmented, Switch } from '../../components'
import { CommitField } from './CommitField'
import type { Laser } from './useLaser'

const STEPS = [0.1, 1, 10, 50].map((v) => ({ value: v, label: String(v) }))

type Props = { cfg: ConfigResponse; m: MachineState; laser: Laser; act: (f: () => Promise<unknown>) => void }

/** Position fields, direction pad with Home, step, speed and continuous jog: everything for moving the head by hand. */
export function LaserMove({ cfg, m, laser: L, act }: Props) {
  const { s, update } = L
  const unit = prefsOf(cfg.config).speedUnit
  const lim = speedInput(unit)
  const goAxis = (axis: 'x' | 'y', v: number) => {
    const p = { x: L.pos.x, y: L.pos.y, [axis]: v }
    if (p.x < 0 || p.y < 0 || p.x > cfg.bedWidth || p.y > cfg.bedHeight) { act(() => Promise.reject(new Error(`Position must be inside the bed (${cfg.bedWidth} × ${cfg.bedHeight} mm)`))); return }
    L.goTo(p)
  }
  return (
    <>
      <div className="geo">
        <CommitField label="X" unit="mm" disabled={!L.canMove} value={L.pos.x} min={0} max={cfg.bedWidth} onCommit={(v) => goAxis('x', v)} />
        <CommitField label="Y" unit="mm" disabled={!L.canMove} value={L.pos.y} min={0} max={cfg.bedHeight} onCommit={(v) => goAxis('y', v)} />
      </div>
      <div className="lj">
        <JogPad disabled={!L.canMove} homeDisabled={!m.connected || L.busy} onPress={L.press} onRelease={L.stop} onHome={() => act(api.home)} />
        <div className="ljs">
          <span className="lb">Step <span className="muted">mm</span></span>
          <Segmented mono aria-label="Jog distance" options={STEPS} value={s.step} onChange={(v) => update({ step: v })} />
          <NumField key={unit} label="Speed" unit={unit} min={lim.min} max={lim.max} step={lim.step} defaultValue={speedToUnit(s.feed, unit)}
            onChange={(e) => {
              const v = speedFromUnit(parseFloat(e.target.value), unit)
              if (Number.isFinite(v) && v >= 10 && v <= 20000) update({ feed: Math.round(v) })
            }} />
          <Switch label="Continuous" checked={s.continuous} onChange={(e) => update({ continuous: e.target.checked })} />
        </div>
      </div>
    </>
  )
}
