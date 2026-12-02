import { useState } from 'react'
import { api, type Config, type ConfigResponse, type MachineState, type UIPrefs } from './api'
import { prefsOf } from './prefs'
import { CameraStep, LaserStep } from './Setup'

// Device settings describe the hardware (laser, camera); Settings are
// preferences of the app itself.
const DEVICE = ['Laser', 'Camera'] as const
const APP = ['Units & Grid'] as const
type Section = (typeof DEVICE)[number] | (typeof APP)[number]

// Settings for an already set-up laser: a menu on the left, the selected
// section on the right, one Save for everything. The first-run wizard lives
// in Setup.tsx and only covers what is needed to get going.
export function Settings({ kind, cfg, machine, onDone, onCancel }: {
  kind: 'device' | 'app'; cfg: ConfigResponse; machine: MachineState; onDone: (c: ConfigResponse) => void; onCancel: () => void
}) {
  const sections: readonly Section[] = kind === 'device' ? DEVICE : APP
  const [section, setSection] = useState<Section>(sections[0])
  const [draft, setDraft] = useState<Config>(cfg.config)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const dirty = JSON.stringify(draft) !== JSON.stringify(cfg.config)

  const save = async () => {
    setSaving(true)
    setError('')
    try { onDone(await api.saveSetup(draft)) }
    catch (e) { setError((e as Error).message) }
    finally { setSaving(false) }
  }

  return (
    <div className="settings">
      <header className="setup-head">
        <h1>{kind === 'device' ? 'Device settings' : 'Settings'}</h1>
        <span className="grow" />
        <button className="ghost" onClick={onCancel}>{dirty ? 'Discard' : 'Close'}</button>
        <button className="primary" disabled={!dirty || saving || !draft.serialPort} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </header>
      <div className="settings-body">
        <nav className="settings-menu card">
          {sections.map((s) => (
            <button key={s} className={s === section ? 'on' : ''} onClick={() => setSection(s)}>{s}</button>
          ))}
          {kind === 'app' && <p className="muted small">Material settings are in the Material card next to the bed.</p>}
        </nav>
        <section className="card setup-body">
          <h2>{section}</h2>
          {section === 'Laser' && <LaserStep draft={draft} setDraft={setDraft} machine={machine} />}
          {section === 'Camera' && <CameraStep draft={draft} setDraft={setDraft} />}
          {section === 'Units & Grid' && <UnitsGrid draft={draft} setDraft={setDraft} />}
          {error && <p className="error">{error}</p>}
        </section>
      </div>
    </div>
  )
}

function UnitsGrid({ draft, setDraft }: { draft: Config; setDraft: (c: Config) => void }) {
  const p = prefsOf(draft)
  const set = (patch: Partial<UIPrefs>) => setDraft({ ...draft, ui: { ...p, ...patch } })
  const num = (key: 'gridSpace' | 'gridSnap' | 'clickTolerance' | 'objectSnap', min: number, max: number, step: number) => (
    <input type="number" min={min} max={max} step={step} value={p[key]} onChange={(e) => set({ [key]: +e.target.value })} />
  )
  return (
    <div className="form">
      <label>
        Speed units
        <select value={p.speedUnit} onChange={(e) => set({ speedUnit: e.target.value as UIPrefs['speedUnit'] })}>
          <option value="mm/min">mm/min (better for diode)</option>
          <option value="mm/s">mm/sec (better for CO2 and galvo)</option>
        </select>
      </label>
      <p className="muted small">Only changes how speeds are shown and typed. The laser always gets mm/min.</p>
      <label>
        Grid contrast
        <select value={p.gridContrast} onChange={(e) => set({ gridContrast: e.target.value as UIPrefs['gridContrast'] })}>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      </label>
      <label>
        Virtual grid space (mm)
        {num('gridSpace', 1, 100, 1)}
      </label>
      <label>
        Grid snap distance (mm)
        {num('gridSnap', 0, 50, 0.5)}
      </label>
      <p className="muted small">Dragging a job or zone snaps to a grid line within this distance. 0 turns it off. At most half the grid space.</p>
      <label>
        Click selection tolerance (pixels)
        {num('clickTolerance', 0, 50, 1)}
      </label>
      <label>
        Object snap distance (pixels)
        {num('objectSnap', 0, 50, 1)}
      </label>
      <p className="muted small">Snap to the bed edges, the zone and the job's edges within this distance on screen. 0 turns it off.</p>
    </div>
  )
}
