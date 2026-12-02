import { useState } from 'react'
import { api, type Config, type ConfigResponse, type MachineState } from '../../lib/api'
import { Button, Card, Page, PageHeader, SideMenu, type SideMenuItem } from '../../components'
import { CameraStep } from '../setup/CameraStep'
import { LaserStep } from '../setup/LaserStep'
import { BasicSettings } from './BasicSettings'
import { JobChecklist } from './JobChecklist'
import { CameraView, MoveIncrements, Snapping, UnitsGrid } from './PrefsForms'
import { WorkArea } from './WorkArea'
import './settings.css'

// Device settings describe the hardware (laser, camera); Settings are
// preferences of the app itself.
const DEVICE = ['Laser', 'Basic settings', 'Job checklist', 'Camera', 'Work area'] as const
// Menu entries shown indented under the entry above them.
const SUB: readonly string[] = ['Job checklist']
const APP = ['Units & Grid', 'Snapping', 'Move increments', 'Camera view'] as const
type Section = (typeof DEVICE)[number] | (typeof APP)[number]

const menu = (sections: readonly Section[]): SideMenuItem<Section>[] => sections.map((s) => ({ id: s, label: s, sub: SUB.includes(s) }))

// Settings for an already set-up laser: a menu on the left, the selected
// section on the right, one Save for everything. The first-run wizard lives
// in features/setup and only covers what is needed to get going.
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
    <Page>
      <PageHeader title={kind === 'device' ? 'Device settings' : 'Settings'}>
        <Button variant="ghost" onClick={onCancel}>{dirty ? 'Discard' : 'Close'}</Button>
        <Button variant="primary" disabled={!dirty || saving || !draft.serialPort} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
      </PageHeader>
      <div className="settings-body">
        <SideMenu items={menu(sections)} value={section} onChange={setSection}>
          {kind === 'app' && <p className="muted small">Material settings are in the Material card next to the bed.</p>}
        </SideMenu>
        <Card as="section" className="settings-panel">
          <h2>{section}</h2>
          {section === 'Laser' && <LaserStep draft={draft} setDraft={setDraft} machine={machine} />}
          {section === 'Basic settings' && <BasicSettings draft={draft} setDraft={setDraft} />}
          {section === 'Job checklist' && <JobChecklist draft={draft} setDraft={setDraft} />}
          {section === 'Camera' && <CameraStep draft={draft} setDraft={setDraft} />}
          {section === 'Work area' && <WorkArea draft={draft} setDraft={setDraft} machine={machine} />}
          {section === 'Units & Grid' && <UnitsGrid draft={draft} setDraft={setDraft} />}
          {section === 'Snapping' && <Snapping draft={draft} setDraft={setDraft} />}
          {section === 'Move increments' && <MoveIncrements draft={draft} setDraft={setDraft} />}
          {section === 'Camera view' && <CameraView draft={draft} setDraft={setDraft} />}
          {error && <p className="error">{error}</p>}
        </Card>
      </div>
    </Page>
  )
}
