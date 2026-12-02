import { useState } from 'react'
import { api, type Config, type ConfigResponse, type Op, type UIPrefs } from './api'
import { prefsOf, speedFromUnit, speedToUnit } from './prefs'

type StepProps = { draft: Config; setDraft: (c: Config) => void }

export function MaterialCard({ cfg, disabled, onSaved }: { cfg: ConfigResponse; disabled: boolean; onSaved: (c: ConfigResponse) => void }) {
  const [draft, setDraft] = useState<Config>(cfg.config)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const dirty = JSON.stringify(draft.preset) !== JSON.stringify(cfg.config.preset) || draft.frame.power !== cfg.config.frame.power
  const save = async () => {
    setSaving(true)
    setError('')
    try { onSaved(await api.saveSetup({ ...cfg.config, preset: draft.preset, frame: draft.frame })) }
    catch (e) { setError((e as Error).message) }
    finally { setSaving(false) }
  }
  return (
    <details className="card material">
      <summary><b>Material</b> <span className="muted small">{cfg.preset.name}</span></summary>
      <MaterialForm draft={draft} setDraft={setDraft} unit={prefsOf(cfg.config).speedUnit} />
      {error && <p className="error small">{error}</p>}
      <button className="primary" disabled={!dirty || saving || disabled} onClick={save}>{saving ? 'Saving…' : 'Save material'}</button>
    </details>
  )
}

function MaterialForm({ draft, setDraft, unit }: StepProps & { unit: UIPrefs['speedUnit'] }) {
  const p = draft.preset
  const setOp = (k: 'cut' | 'score' | 'engrave', op: Op) => setDraft({ ...draft, preset: { ...p, [k]: op } })
  return (
    <div>
      <p className="hint">
        Starting values for 3 mm plywood on a 20 W diode. A 10 W laser needs lower speeds. Run a small test cut and adjust.
      </p>
      <label>
        Material name
        <input value={p.name} onChange={(e) => setDraft({ ...draft, preset: { ...p, name: e.target.value } })} />
      </label>
      <table className="ops">
        <thead>
          <tr><th /><th>Power %</th><th>Speed {unit}</th><th>Passes</th></tr>
        </thead>
        <tbody>
          <OpRow label="Cut" sub="red lines in SVGs" unit={unit} op={p.cut} set={(o) => setOp('cut', o)} />
          <OpRow label="Engrave lines" sub="other SVG lines" unit={unit} op={p.score} set={(o) => setOp('score', o)} />
          <OpRow label="Engrave image" sub="photos, PNG, JPG" unit={unit} op={p.engrave} set={(o) => setOp('engrave', o)} />
        </tbody>
      </table>
      <div className="grid2">
        <label className="check">
          <input type="checkbox" checked={p.airAssist} onChange={(e) => setDraft({ ...draft, preset: { ...p, airAssist: e.target.checked } })} />
          Air assist on during jobs (M8)
        </label>
        <label>
          Frame laser power %
          <input type="number" min={0} max={5} step={0.5} value={draft.frame.power}
            onChange={(e) => setDraft({ ...draft, frame: { ...draft.frame, power: +e.target.value } })} />
        </label>
      </div>
    </div>
  )
}

function OpRow({ label, sub, op, set, unit }: { label: string; sub: string; op: Op; set: (o: Op) => void; unit: UIPrefs['speedUnit'] }) {
  return (
    <tr>
      <td><b>{label}</b><div className="muted small">{sub}</div></td>
      <td><input type="number" min={0} max={100} value={op.power} onChange={(e) => set({ ...op, power: +e.target.value })} /></td>
      <td><input type="number" min={unit === 'mm/s' ? 0.5 : 10} max={unit === 'mm/s' ? 330 : 20000} step={unit === 'mm/s' ? 0.5 : 50}
        value={speedToUnit(op.speed, unit)} onChange={(e) => set({ ...op, speed: speedFromUnit(+e.target.value, unit) })} /></td>
      <td><input type="number" min={1} max={20} value={op.passes} onChange={(e) => set({ ...op, passes: +e.target.value })} /></td>
    </tr>
  )
}
