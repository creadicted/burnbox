import { useState } from 'react'
import { api, type Config, type ConfigResponse, type MachineState } from './api'
import { CameraStep, LaserStep } from './Setup'

const TABS = ['Laser', 'Camera'] as const

// Settings for an already set-up laser: free navigation between sections,
// one Save for everything. The first-run wizard lives in Setup.tsx.
export function Settings({ cfg, machine, onDone, onCancel }: {
  cfg: ConfigResponse; machine: MachineState; onDone: (c: ConfigResponse) => void; onCancel: () => void
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Laser')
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
    <div className="setup">
      <header className="setup-head">
        <h1>Settings</h1>
        <span className="grow" />
        <button className="ghost" onClick={onCancel}>{dirty ? 'Discard' : 'Close'}</button>
        <button className="primary" disabled={!dirty || saving || !draft.serialPort} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </header>
      <ol className="steps">
        {TABS.map((t) => (
          <li key={t} className={`tab ${t === tab ? 'on' : ''}`} onClick={() => setTab(t)}>{t}</li>
        ))}
      </ol>
      <section className="card setup-body">
        {tab === 'Laser' && <LaserStep draft={draft} setDraft={setDraft} machine={machine} />}
        {tab === 'Camera' && <CameraStep draft={draft} setDraft={setDraft} />}
      </section>
      {error && <p className="error">{error}</p>}
      <p className="muted small">Material settings are in the Material card next to the bed.</p>
    </div>
  )
}
