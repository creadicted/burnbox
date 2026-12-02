import { api, type ConfigResponse, type MachineState } from '../../lib/api'
import { prefsOf, speedFromUnit, speedInput, speedToUnit } from '../../lib/prefs'
import { Button, IconFlame, IconMapPin, IconPlus, IconX, JogPad, NumField, Segmented, Switch } from '../../components'
import { CommitField } from './CommitField'
import { MAX_FIRE, type Laser } from './useLaser'

const STEPS = [0.1, 1, 10, 50].map((v) => ({ value: v, label: String(v) }))
const fmt = (n: number) => String(Math.round(n * 10) / 10)

type Props = { cfg: ConfigResponse; m: MachineState; laser: Laser; act: (f: () => Promise<unknown>) => void }

/** Move the head: position fields, pad, step, speed, saved positions and the low-power fire. */
export function LaserTab({ cfg, m, laser: L, act }: Props) {
  const { s, update } = L
  const unit = prefsOf(cfg.config).speedUnit
  const lim = speedInput(unit)
  const goAxis = (axis: 'x' | 'y', v: number) => {
    const p = { x: L.pos.x, y: L.pos.y, [axis]: v }
    if (p.x < 0 || p.y < 0 || p.x > cfg.bedWidth || p.y > cfg.bedHeight) { act(() => Promise.reject(new Error(`Position must be inside the bed (${cfg.bedWidth} × ${cfg.bedHeight} mm)`))); return }
    L.goTo(p)
  }
  return (
    <div className="tab-body">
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
      <p className="hint small">Type X or Y and press Enter to go there. Alt and the arrow keys move the laser.</p>

      <div className="saved">
        {s.positions.map((p) => (
          <span key={`${p.x},${p.y}`} className="chip small-chip">
            <button type="button" disabled={!L.canMove} title="Move here" onClick={() => L.goTo(p)}><IconMapPin size={14} />{fmt(p.x)}, {fmt(p.y)}</button>
            <button type="button" className="chip-x" aria-label={`Remove ${fmt(p.x)}, ${fmt(p.y)}`} onClick={() => update({ positions: s.positions.filter((q) => q !== p) })}><IconX size={12} /></button>
          </span>
        ))}
        <Button size="sm" disabled={!m.connected || s.positions.length >= 4} title={s.positions.length >= 4 ? 'Remove a saved position first' : 'Remember where the laser is'} icon={<IconPlus size={14} />} onClick={L.savePos}>Save position</Button>
      </div>

      <div className="geo">
        <NumField label="Power" unit="%" min={0.5} max={MAX_FIRE} step={0.5} value={s.fire} title="Percent of full power, at most 10"
          onChange={(e) => { const v = parseFloat(e.target.value); if (v > 0) update({ fire: Math.min(v, MAX_FIRE) }) }} />
        <Button variant={m.firing ? 'fire' : 'default'} disabled={!L.canFire} icon={<IconFlame size={16} />}
          onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); L.fireStart() } }}
          onPointerUp={L.fireEnd} onPointerCancel={L.fireEnd} onBlur={L.fireEnd} onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => { if (!e.repeat && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); L.fireStart() } }}
          onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') L.fireEnd() }}>
          {m.firing ? 'Firing…' : 'Hold to fire'}
        </Button>
      </div>
      <p className="hint small">For focusing and positioning at low power. Wear eye protection.</p>
    </div>
  )
}
