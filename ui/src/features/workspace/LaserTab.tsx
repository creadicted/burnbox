import type { ConfigResponse, MachineState } from '../../lib/api'
import { Button, IconFlame, IconMapPin, IconPlus, IconX, NumField } from '../../components'
import { LaserMove } from './LaserMove'
import { MAX_FIRE, type Laser } from './useLaser'

const fmt = (n: number) => String(Math.round(n * 10) / 10)

type Props = { cfg: ConfigResponse; m: MachineState; laser: Laser; act: (f: () => Promise<unknown>) => void }

/** Move the head: position fields, pad, step, speed, saved positions and the low-power fire. */
export function LaserTab({ cfg, m, laser: L, act }: Props) {
  const { s, update } = L
  return (
    <div className="tab-body">
      <LaserMove cfg={cfg} m={m} laser={L} act={act} />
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
