import { useState } from 'react'
import { api, type Config, type ConfigResponse, type MachineState } from '../../lib/api'
import { Button, Sheet } from '../../components'
import { CalibrateStep } from '../setup/CalibrateStep'
import { CameraStep } from '../setup/CameraStep'
import { LaserStep } from '../setup/LaserStep'
import { BasicSettings } from './BasicSettings'
import { JobChecklist } from './JobChecklist'
import { CameraView, MoveIncrements, Snapping, UnitsGrid } from './PrefsForms'
import { WorkArea } from './WorkArea'
import '../guide/guide.css'
import './settings.css'

export type SettingsTab = 'device' | 'app'

const TABS: { id: SettingsTab; label: string }[] = [{ id: 'device', label: 'Device settings' }, { id: 'app', label: 'Preferences' }]
// Device settings describe the hardware (laser, camera); preferences belong to the app itself.
const SECTIONS: Record<SettingsTab, { title: string; items: string[] }[]> = {
  device: [{ title: 'Laser', items: ['Laser', 'Basic settings', 'Job checklist', 'Work area'] }, { title: 'Camera', items: ['Camera', 'Camera calibration'] }],
  app: [{ title: 'Display', items: ['Units & Grid', 'Camera view'] }, { title: 'Editing', items: ['Snapping', 'Move increments'] }],
}

type Props = { cfg: ConfigResponse; machine: MachineState; initialTab: SettingsTab; onClose: () => void; onSaved: (c: ConfigResponse) => void; onNotify: (m: string) => void }

/** Device settings and preferences in one sheet, laid out like the settings guide: tabs on top, sections on the left. */
export function SettingsSheet({ cfg, machine, initialTab, onClose, onSaved, onNotify }: Props) {
  const [tab, setTab] = useState<SettingsTab>(initialTab)
  const [section, setSection] = useState(SECTIONS[initialTab][0].items[0])
  const [draft, setDraft] = useState<Config>(cfg.config)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const dirty = JSON.stringify(draft) !== JSON.stringify(cfg.config)

  const pick = (t: SettingsTab) => { setTab(t); setSection(SECTIONS[t][0].items[0]) }
  const save = async () => {
    setSaving(true); setError('')
    try { onSaved(await api.saveSetup(draft)); onNotify('Saved'); onClose() }
    catch (e) { setError((e as Error).message) } finally { setSaving(false) }
  }
  const p = { draft, setDraft }

  return (
    <Sheet wide title="Settings" onClose={onClose}
      actions={
        <div className="guide-tabs" role="tablist">
          {TABS.map((t, i) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => pick(t.id)}><i>{i + 1}</i>{t.label}</button>
          ))}
        </div>
      }>
      <div className="gb">
        <div className="gnav">
          {SECTIONS[tab].map((g) => (
            <div key={g.title} style={{ display: 'contents' }}>
              <small>{g.title}</small>
              {g.items.map((s) => <button key={s} className={s === section ? 'on' : ''} onClick={() => setSection(s)}>{s}</button>)}
            </div>
          ))}
        </div>
        <div className="gd">
          <h4>{section}</h4>
          {section === 'Laser' && <LaserStep {...p} machine={machine} />}
          {section === 'Basic settings' && <BasicSettings {...p} />}
          {section === 'Job checklist' && <JobChecklist {...p} />}
          {section === 'Camera' && <CameraStep {...p} />}
          {section === 'Camera calibration' && <CalibrateStep {...p} machine={machine} />}
          {section === 'Work area' && <WorkArea {...p} machine={machine} />}
          {section === 'Units & Grid' && <UnitsGrid {...p} />}
          {section === 'Snapping' && <Snapping {...p} />}
          {section === 'Move increments' && <MoveIncrements {...p} />}
          {section === 'Camera view' && <CameraView {...p} />}
        </div>
      </div>
      <div className="sheet-foot">
        {error && <span className="error small">{error}</span>}
        <span className="grow" />
        {dirty && <Button variant="ghost" onClick={() => setDraft(cfg.config)}>Discard</Button>}
        <Button variant="primary" disabled={!dirty || saving || !draft.serialPort} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
      </div>
    </Sheet>
  )
}
