import { useState } from 'react'
import { api, type ConfigResponse, type Op, type Preset } from '../../lib/api'
import { prefsOf, speedFromUnit, speedInput, speedToUnit } from '../../lib/prefs'
import { Button, cx, IconBook, IconTestPipe, Input, NumField, Sheet, Switch } from '../../components'
import { Swatch } from '../workspace/MaterialPicker'
import './materials.css'

type Props = {
  cfg: ConfigResponse; running: boolean
  onClose: () => void; onSaved: (c: ConfigResponse) => void
  onGuide: (tab: 'basics' | 'grid') => void
  onNotify: (msg: string, error?: boolean) => void
}

const ROWS: { k: 'cut' | 'score' | 'engrave'; label: string }[] = [
  { k: 'cut', label: 'Cut' }, { k: 'score', label: 'Engrave lines' }, { k: 'engrave', label: 'Engrave image' },
]

/** Edit the active material: its three operations, air assist, line interval and overscan. */
export function MaterialSheet({ cfg, running, onClose, onSaved, onGuide, onNotify }: Props) {
  const [p, setP] = useState<Preset>(cfg.config.preset)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const unit = prefsOf(cfg.config).speedUnit
  const lim = speedInput(unit)
  const dirty = JSON.stringify(p) !== JSON.stringify(cfg.config.preset)
  const set = (k: 'cut' | 'score' | 'engrave', o: Op) => setP({ ...p, [k]: o })

  const save = async () => {
    setSaving(true); setError('')
    try { await api.savePreset(p); onSaved(await api.config()); onNotify(`${p.name} saved`); onClose() }
    catch (e) { setError((e as Error).message) } finally { setSaving(false) }
  }

  return (
    <Sheet title="Edit material" onClose={onClose}
      actions={<>
        <Button size="sm" variant="ghost" icon={<IconBook size={14} />} onClick={() => onGuide('basics')}>Settings guide</Button>
        <Button size="sm" variant="ghost" icon={<IconTestPipe size={14} />} onClick={() => onGuide('grid')}>Test grid</Button>
      </>}>
      <div className="matsheet">
        <div className="mat-name"><Swatch p={p} size={40} />
          <div className="grow"><b>{p.name}</b>
            <div className="muted small">{p.starting ? 'Typical starting values for a 20 W diode. A 10 W laser needs lower speeds. Run a test grid and save what works.' : p.note || 'Your values.'}</div></div></div>
        <table className="mat">
          <thead><tr><th /><th>Power %</th><th>Speed {unit}</th><th>Passes</th></tr></thead>
          <tbody>
            {ROWS.map(({ k, label }) => {
              const o = p[k]
              return (
                <tr key={k} className={cx(o.off && 'off')}>
                  <td><label className="usebox"><input type="checkbox" checked={!o.off} aria-label={`Use ${label}`} onChange={(e) => set(k, { ...o, off: !e.target.checked })} />{label}</label></td>
                  <td><NumField aria-label={`${label} power`} min={0} max={100} disabled={o.off} value={o.power} onChange={(e) => set(k, { ...o, power: e.target.valueAsNumber || 0 })} /></td>
                  <td><NumField aria-label={`${label} speed`} {...lim} disabled={o.off} value={speedToUnit(o.speed, unit)} onChange={(e) => set(k, { ...o, speed: speedFromUnit(e.target.valueAsNumber || 0, unit) })} /></td>
                  <td><NumField aria-label={`${label} passes`} min={1} max={20} step={1} disabled={o.off} value={o.passes} onChange={(e) => set(k, { ...o, passes: Math.round(e.target.valueAsNumber) || 1 })} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="toggle"><Switch label="Air assist on during jobs" checked={p.airAssist} onChange={(e) => setP({ ...p, airAssist: e.target.checked })} /></div>
        <div className="toggle"><span>Line interval</span>
          <NumField aria-label="Line interval" unit="mm" min={0.03} max={1} step={0.01} value={p.lineInterval} className="narrow" onChange={(e) => setP({ ...p, lineInterval: e.target.valueAsNumber || 0.1 })} /></div>
        <div className="toggle"><span>Overscan</span>
          <NumField aria-label="Overscan" unit="mm" min={0} max={20} step={0.5} value={p.overscan} className="narrow" onChange={(e) => setP({ ...p, overscan: e.target.valueAsNumber || 0 })} /></div>
        <label className="fl">Note<Input value={p.note ?? ''} maxLength={200} placeholder="e.g. mask with tape" onChange={(e) => setP({ ...p, note: e.target.value })} /></label>
      </div>
      <div className="sheet-foot">
        {error && <span className="error small">{error}</span>}
        {running && <span className="muted small">Stop the job before saving.</span>}
        <span className="grow" />
        {dirty && <Button variant="ghost" onClick={() => setP(cfg.config.preset)}>Discard</Button>}
        <Button variant="primary" disabled={!dirty || saving || running} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
      </div>
    </Sheet>
  )
}
