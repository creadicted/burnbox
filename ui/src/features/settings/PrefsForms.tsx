import type { UIPrefs } from '../../lib/api'
import type { DraftProps } from '../../lib/draft'
import { prefsOf } from '../../lib/prefs'
import { Checkbox, Field, Form, Input, Select } from '../../components'

// Shared plumbing for the preference forms.
function usePrefs({ draft, setDraft }: DraftProps) {
  const p = prefsOf(draft)
  const set = (patch: Partial<UIPrefs>) => setDraft({ ...draft, ui: { ...p, ...patch } })
  const num = (key: 'gridSpace' | 'gridSnap' | 'clickTolerance' | 'objectSnap' | 'nudgeCtrl' | 'nudgeArrow' | 'nudgeShift', min: number, max: number, step: number) => (
    <Input type="number" min={min} max={max} step={step} value={p[key]} onChange={(e) => set({ [key]: +e.target.value })} />
  )
  return { p, set, num }
}

export function UnitsGrid(props: DraftProps) {
  const { p, set, num } = usePrefs(props)
  return (
    <Form>
      <Field label="Speed units" hint="Only changes how speeds are shown and typed. The laser always gets mm/min.">
        <Select value={p.speedUnit} onChange={(e) => set({ speedUnit: e.target.value as UIPrefs['speedUnit'] })}>
          <option value="mm/min">mm / min (better for diode)</option>
          <option value="mm/s">mm / sec (better for CO2 and galvo)</option>
          <option value="in/min">inches / min</option>
          <option value="in/s">inches / sec</option>
        </Select>
      </Field>
      <Field label="Sizes shown in" hint="Job and zone sizes. Distances in these settings stay in mm.">
        <Select value={p.lengthUnit} onChange={(e) => set({ lengthUnit: e.target.value as UIPrefs['lengthUnit'] })}>
          <option value="mm">Millimetres</option>
          <option value="in">Inches</option>
        </Select>
      </Field>
      <Field label="Grid contrast">
        <Select value={p.gridContrast} onChange={(e) => set({ gridContrast: e.target.value as UIPrefs['gridContrast'] })}>
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </Select>
      </Field>
      <Field label="Visual grid spacing (mm)">{num('gridSpace', 1, 100, 1)}</Field>
    </Form>
  )
}

export function Snapping(props: DraftProps) {
  const { p, set, num } = usePrefs(props)
  return (
    <Form>
      <Checkbox checked={p.snapGrid} onChange={(e) => set({ snapGrid: e.target.checked })} label="Snap to grid" />
      <Field label="Grid snap distance (mm)" hint="Snaps to a grid line within this distance. At most half the grid space.">{num('gridSnap', 0, 50, 0.5)}</Field>
      <Checkbox checked={p.snapObjects} onChange={(e) => set({ snapObjects: e.target.checked })} label="Snap to objects" />
      <Field label="Object snap distance (pixels)" hint="Snaps to the bed edges, the zone and the job's edges within this distance on screen.">{num('objectSnap', 0, 50, 1)}</Field>
      <Field label="Click selection tolerance (pixels)">{num('clickTolerance', 0, 50, 1)}</Field>
    </Form>
  )
}

export function MoveIncrements(props: DraftProps) {
  const { num } = usePrefs(props)
  return (
    <Form>
      <p className="muted small">Arrow keys move the job on the bed when nothing is being edited.</p>
      <Field label="Ctrl + arrow (mm)">{num('nudgeCtrl', 0.01, 100, 0.1)}</Field>
      <Field label="Arrow (mm)">{num('nudgeArrow', 0.01, 100, 0.5)}</Field>
      <Field label="Shift + arrow (mm)">{num('nudgeShift', 0.01, 100, 1)}</Field>
    </Form>
  )
}

export function CameraView(props: DraftProps) {
  const { p, set } = usePrefs(props)
  return (
    <Form>
      <Field label="Camera view">
        <Select value={p.cameraView} onChange={(e) => set({ cameraView: e.target.value as UIPrefs['cameraView'] })}>
          <option value="color">Full color</option>
          <option value="bw">Black and white</option>
        </Select>
      </Field>
      <Checkbox checked={p.cameraRotate} onChange={(e) => set({ cameraRotate: e.target.checked })} label="Rotate the camera image 90 degrees" />
    </Form>
  )
}
