import type { Config } from '../../lib/api'
import type { DraftProps } from '../../lib/draft'
import { Checkbox, Columns, Field, Fieldset, Form, Input, Radio } from '../../components'

export function BasicSettings({ draft, setDraft }: DraftProps) {
  const set = (patch: Partial<Config>) => setDraft({ ...draft, ...patch })
  const fin = draft.finish ?? { enabled: false, x: 0, y: 0 }
  const frame = draft.frame
  return (
    <Form>
      <h3>Job</h3>
      <Checkbox checked={fin.enabled} onChange={(e) => set({ finish: { ...fin, enabled: e.target.checked } })} label="Return to finish position after a job" />
      <Columns>
        <Field label="X (mm)"><Input type="number" min={0} step={1} disabled={!fin.enabled} value={fin.x} onChange={(e) => set({ finish: { ...fin, x: +e.target.value } })} /></Field>
        <Field label="Y (mm)"><Input type="number" min={0} step={1} disabled={!fin.enabled} value={fin.y} onChange={(e) => set({ finish: { ...fin, y: +e.target.value } })} /></Field>
      </Columns>
      <p className="muted small">Bed position with the front-left corner as 0, 0. A job is refused if this is outside the bed.</p>

      <h3>Framing</h3>
      <Checkbox
        checked={!!draft.frameContinuous}
        onChange={(e) => set({ frameContinuous: e.target.checked })}
        label="Frame continuously"
        hint="Traces the outline over and over (up to 100 laps) until you press Stop. Handy for placing material."
      />
      <Columns>
        <Field label="Laser power while framing (%)">
          <Input type="number" min={0} max={100} step={0.5} value={frame.power} onChange={(e) => set({ frame: { ...frame, power: +e.target.value } })} />
        </Field>
        <Field label="Frame speed (mm/min)">
          <Input type="number" min={1} max={60000} step={100} value={frame.speed} onChange={(e) => set({ frame: { ...frame, speed: +e.target.value } })} />
        </Field>
      </Columns>
      <p className="warn small">The laser is on while the head traces the outline. Use a very low power (about 1 %) so the dot is visible, or 0 % to move the head with the laser off.</p>

      <h3>G-code</h3>
      <Fieldset legend="Air assist command">
        {(['M7', 'M8'] as const).map((c) => (
          <Radio key={c} name="air" checked={(draft.airAssistCmd ?? 'M8') === c} onChange={() => set({ airAssistCmd: c })}
            label={<>{c}{c === 'M8' && <span className="muted small"> (default, flood coolant)</span>}</>} />
        ))}
      </Fieldset>
      <p className="muted small">Which command switches the air pump on. Whether air assist is used at all is in the Material card.</p>
      <Field label="Fast whitespace scan (mm/min, 0 = off)" hint="Speed through blank stretches of an image engrave, when faster than the engrave speed. Saves time on images with big empty areas.">
        <Input type="number" min={0} max={60000} step={500} value={draft.whitespaceSpeed ?? 0} onChange={(e) => set({ whitespaceSpeed: +e.target.value })} />
      </Field>
    </Form>
  )
}
