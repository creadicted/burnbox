import { useState } from 'react'
import { api, type Config, type ConfigResponse, type MachineState, type Origin, type UIPrefs } from './api'
import { prefsOf } from './prefs'
import { CameraStep, LaserStep } from './Setup'

// Device settings describe the hardware (laser, camera); Settings are
// preferences of the app itself.
const DEVICE = ['Laser', 'Basic settings', 'Job checklist', 'Camera', 'Work area'] as const
// Menu entries shown indented under the entry above them.
const SUB: readonly string[] = ['Job checklist']
const APP = ['Units & Grid', 'Snapping', 'Move increments', 'Camera view'] as const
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
            <button key={s} className={(s === section ? 'on' : '') + (SUB.includes(s) ? ' sub' : '')} onClick={() => setSection(s)}>{s}</button>
          ))}
          {kind === 'app' && <p className="muted small">Material settings are in the Material card next to the bed.</p>}
        </nav>
        <section className="card setup-body">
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
        </section>
      </div>
    </div>
  )
}

type FormProps = { draft: Config; setDraft: (c: Config) => void }

// Shared plumbing for the preference forms.
function usePrefs({ draft, setDraft }: FormProps) {
  const p = prefsOf(draft)
  const set = (patch: Partial<UIPrefs>) => setDraft({ ...draft, ui: { ...p, ...patch } })
  const num = (key: 'gridSpace' | 'gridSnap' | 'clickTolerance' | 'objectSnap' | 'nudgeCtrl' | 'nudgeArrow' | 'nudgeShift', min: number, max: number, step: number) => (
    <input type="number" min={min} max={max} step={step} value={p[key]} onChange={(e) => set({ [key]: +e.target.value })} />
  )
  return { p, set, num }
}

// Laid out like the bed on screen: back row on top, front row (camera side) below.
const ORIGINS: { id: Origin; label: string }[][] = [
  [{ id: 'back-left', label: 'Back left' }, { id: 'back-right', label: 'Back right' }],
  [{ id: 'front-left', label: 'Front left' }, { id: 'front-right', label: 'Front right' }],
]

function WorkArea({ draft, setDraft, machine }: FormProps & { machine: MachineState }) {
  const fromCtl = draft.bedFromController !== false
  const s = machine.settings ?? {}
  const size = (key: 'bedWidth' | 'bedHeight') => (
    <input type="number" min={10} max={2000} value={draft[key]} disabled={fromCtl} onChange={(e) => setDraft({ ...draft, [key]: +e.target.value })} />
  )
  return (
    <div className="form">
      <label className="check">
        <input type="checkbox" checked={fromCtl} onChange={(e) => setDraft({ ...draft, bedFromController: e.target.checked })} />
        Use the work area reported by the controller ($130/$131)
      </label>
      <p className="muted small">
        {s.$130 ? `The controller reports ${+s.$130} × ${+s.$131} mm.` : 'Not connected, so the size below is used.'} Turn this off to type your own size.
      </p>
      <div className="grid2">
        <label>Width X (mm){size('bedWidth')}</label>
        <label>Height Y (mm){size('bedHeight')}</label>
      </div>
      <fieldset className="origin">
        <legend>Origin: where the machine's X0 Y0 is</legend>
        {ORIGINS.map((row, i) => (
          <div key={i} className="origin-row">
            {row.map((o) => (
              <label key={o.id} className="check">
                <input type="radio" name="origin" checked={(draft.origin ?? 'front-left') === o.id} onChange={() => setDraft({ ...draft, origin: o.id })} />
                {o.label}{o.id === 'front-left' && <span className="muted small"> (Ortur R2)</span>}
              </label>
            ))}
          </div>
        ))}
      </fieldset>
      <p className="muted small">
        The corner the head goes to when homed, and where machine coordinates start (they must grow into the bed from there).
        Burnbox always shows the bed with the front at the bottom and converts the coordinates it sends. Check with a small zone
        after changing this.
      </p>
    </div>
  )
}

function UnitsGrid(props: FormProps) {
  const { p, set, num } = usePrefs(props)
  return (
    <div className="form">
      <label>
        Speed units
        <select value={p.speedUnit} onChange={(e) => set({ speedUnit: e.target.value as UIPrefs['speedUnit'] })}>
          <option value="mm/min">mm / min (better for diode)</option>
          <option value="mm/s">mm / sec (better for CO2 and galvo)</option>
          <option value="in/min">inches / min</option>
          <option value="in/s">inches / sec</option>
        </select>
      </label>
      <p className="muted small">Only changes how speeds are shown and typed. The laser always gets mm/min.</p>
      <label>
        Sizes shown in
        <select value={p.lengthUnit} onChange={(e) => set({ lengthUnit: e.target.value as UIPrefs['lengthUnit'] })}>
          <option value="mm">Millimetres</option>
          <option value="in">Inches</option>
        </select>
      </label>
      <p className="muted small">Job and zone sizes. Distances in these settings stay in mm.</p>
      <label>
        Grid contrast
        <select value={p.gridContrast} onChange={(e) => set({ gridContrast: e.target.value as UIPrefs['gridContrast'] })}>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      </label>
      <label>
        Visual grid spacing (mm)
        {num('gridSpace', 1, 100, 1)}
      </label>
    </div>
  )
}

function Snapping(props: FormProps) {
  const { p, set, num } = usePrefs(props)
  return (
    <div className="form">
      <label className="check">
        <input type="checkbox" checked={p.snapGrid} onChange={(e) => set({ snapGrid: e.target.checked })} />
        Snap to grid
      </label>
      <label>
        Grid snap distance (mm)
        {num('gridSnap', 0, 50, 0.5)}
      </label>
      <p className="muted small">Snaps to a grid line within this distance. At most half the grid space.</p>
      <label className="check">
        <input type="checkbox" checked={p.snapObjects} onChange={(e) => set({ snapObjects: e.target.checked })} />
        Snap to objects
      </label>
      <label>
        Object snap distance (pixels)
        {num('objectSnap', 0, 50, 1)}
      </label>
      <p className="muted small">Snaps to the bed edges, the zone and the job's edges within this distance on screen.</p>
      <label>
        Click selection tolerance (pixels)
        {num('clickTolerance', 0, 50, 1)}
      </label>
    </div>
  )
}

function MoveIncrements(props: FormProps) {
  const { num } = usePrefs(props)
  return (
    <div className="form">
      <p className="muted small">Arrow keys move the job on the bed when nothing is being edited.</p>
      <label>Ctrl + arrow (mm){num('nudgeCtrl', 0.01, 100, 0.1)}</label>
      <label>Arrow (mm){num('nudgeArrow', 0.01, 100, 0.5)}</label>
      <label>Shift + arrow (mm){num('nudgeShift', 0.01, 100, 1)}</label>
    </div>
  )
}

function CameraView(props: FormProps) {
  const { p, set } = usePrefs(props)
  return (
    <div className="form">
      <label>
        Camera view
        <select value={p.cameraView} onChange={(e) => set({ cameraView: e.target.value as UIPrefs['cameraView'] })}>
          <option value="color">Full color</option>
          <option value="bw">Black and white</option>
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={p.cameraRotate} onChange={(e) => set({ cameraRotate: e.target.checked })} />
        Rotate the camera image 90 degrees
      </label>
    </div>
  )
}

function BasicSettings({ draft, setDraft }: FormProps) {
  const set = (patch: Partial<Config>) => setDraft({ ...draft, ...patch })
  const fin = draft.finish ?? { enabled: false, x: 0, y: 0 }
  const frame = draft.frame
  return (
    <div className="form">
      <h3>Job</h3>
      <label className="check">
        <input type="checkbox" checked={fin.enabled} onChange={(e) => set({ finish: { ...fin, enabled: e.target.checked } })} />
        Return to finish position after a job
      </label>
      <div className="grid2">
        <label>X (mm)<input type="number" min={0} step={1} disabled={!fin.enabled} value={fin.x} onChange={(e) => set({ finish: { ...fin, x: +e.target.value } })} /></label>
        <label>Y (mm)<input type="number" min={0} step={1} disabled={!fin.enabled} value={fin.y} onChange={(e) => set({ finish: { ...fin, y: +e.target.value } })} /></label>
      </div>
      <p className="muted small">Bed position with the front-left corner as 0, 0. A job is refused if this is outside the bed.</p>

      <h3>Framing</h3>
      <label className="check">
        <input type="checkbox" checked={!!draft.frameContinuous} onChange={(e) => set({ frameContinuous: e.target.checked })} />
        Frame continuously
      </label>
      <p className="muted small">Traces the outline over and over (up to 100 laps) until you press Stop. Handy for placing material.</p>
      <div className="grid2">
        <label>Laser power while framing (%)
          <input type="number" min={0} max={100} step={0.5} value={frame.power} onChange={(e) => set({ frame: { ...frame, power: +e.target.value } })} />
        </label>
        <label>Frame speed (mm/min)
          <input type="number" min={1} max={60000} step={100} value={frame.speed} onChange={(e) => set({ frame: { ...frame, speed: +e.target.value } })} />
        </label>
      </div>
      <p className="warn small">The laser is on while the head traces the outline. Use a very low power (about 1 %) so the dot is visible, or 0 % to move the head with the laser off.</p>

      <h3>G-code</h3>
      <fieldset className="origin">
        <legend>Air assist command</legend>
        <div className="origin-row">
          {(['M7', 'M8'] as const).map((c) => (
            <label key={c} className="check">
              <input type="radio" name="air" checked={(draft.airAssistCmd ?? 'M8') === c} onChange={() => set({ airAssistCmd: c })} />
              {c}{c === 'M8' && <span className="muted small"> (default, flood coolant)</span>}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="muted small">Which command switches the air pump on. Whether air assist is used at all is in the Material card.</p>
      <label>
        Fast whitespace scan (mm/min, 0 = off)
        <input type="number" min={0} max={60000} step={500} value={draft.whitespaceSpeed ?? 0} onChange={(e) => set({ whitespaceSpeed: +e.target.value })} />
      </label>
      <p className="muted small">Speed through blank stretches of an image engrave, when faster than the engrave speed. Saves time on images with big empty areas.</p>
    </div>
  )
}

function JobChecklist({ draft, setDraft }: FormProps) {
  const set = (patch: Partial<Config>) => setDraft({ ...draft, ...patch })
  const cl = draft.checklist ?? { enabled: false, items: [] }
  return (
    <div className="form">
      <label className="check">
        <input type="checkbox" checked={cl.enabled} onChange={(e) => set({ checklist: { ...cl, enabled: e.target.checked } })} />
        Enable job checklist
      </label>
      <label>
        Checklist (one item per line)
        <textarea rows={5} disabled={!cl.enabled} value={cl.items.join('\n')}
          onChange={(e) => set({ checklist: { ...cl, items: e.target.value.split('\n') } })} />
      </label>
      <p className="muted small">Every item must be ticked before Start is enabled, e.g. exhaust fan on, glasses on.</p>
    </div>
  )
}
