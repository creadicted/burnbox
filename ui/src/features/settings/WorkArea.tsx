import type { MachineState, Origin } from '../../lib/api'
import type { DraftProps } from '../../lib/draft'
import { Checkbox, Columns, Field, Fieldset, Form, Input, Radio } from '../../components'

// Laid out like the bed on screen: back row on top, front row (camera side) below.
const ORIGINS: { id: Origin; label: string }[] = [
  { id: 'back-left', label: 'Back left' }, { id: 'back-right', label: 'Back right' },
  { id: 'front-left', label: 'Front left' }, { id: 'front-right', label: 'Front right' },
]

export function WorkArea({ draft, setDraft, machine }: DraftProps & { machine: MachineState }) {
  const fromCtl = draft.bedFromController !== false
  const s = machine.settings ?? {}
  const size = (key: 'bedWidth' | 'bedHeight') => (
    <Input type="number" min={10} max={2000} value={draft[key]} disabled={fromCtl} onChange={(e) => setDraft({ ...draft, [key]: +e.target.value })} />
  )
  return (
    <Form>
      <Checkbox
        checked={fromCtl}
        onChange={(e) => setDraft({ ...draft, bedFromController: e.target.checked })}
        label="Use the work area reported by the controller ($130/$131)"
        hint={`${s.$130 ? `The controller reports ${+s.$130} × ${+s.$131} mm.` : 'Not connected, so the size below is used.'} Turn this off to type your own size.`}
      />
      <Columns>
        <Field label="Width X (mm)">{size('bedWidth')}</Field>
        <Field label="Height Y (mm)">{size('bedHeight')}</Field>
      </Columns>
      <Fieldset legend="Origin: where the machine's X0 Y0 is">
        {ORIGINS.map((o) => (
          <Radio key={o.id} name="origin" checked={(draft.origin ?? 'front-left') === o.id} onChange={() => setDraft({ ...draft, origin: o.id })}
            label={<>{o.label}{o.id === 'front-left' && <span className="muted small"> (Ortur R2)</span>}</>} />
        ))}
      </Fieldset>
      <p className="muted small">
        The corner the head goes to when homed, and where machine coordinates start (they must grow into the bed from there).
        Burnbox always shows the bed with the front at the bottom and converts the coordinates it sends. Check with a small zone
        after changing this.
      </p>
    </Form>
  )
}
