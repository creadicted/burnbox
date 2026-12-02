import type { Config } from '../../lib/api'
import type { DraftProps } from '../../lib/draft'
import { Checkbox, Field, Form, Textarea } from '../../components'

export function JobChecklist({ draft, setDraft }: DraftProps) {
  const set = (patch: Partial<Config>) => setDraft({ ...draft, ...patch })
  const cl = draft.checklist ?? { enabled: false, items: [] }
  return (
    <Form>
      <Checkbox checked={cl.enabled} onChange={(e) => set({ checklist: { ...cl, enabled: e.target.checked } })} label="Enable job checklist" />
      <Field label="Checklist (one item per line)" hint="Every item must be ticked before Start is enabled, e.g. exhaust fan on, glasses on.">
        <Textarea rows={5} disabled={!cl.enabled} value={cl.items.join('\n')} onChange={(e) => set({ checklist: { ...cl, items: e.target.value.split('\n') } })} />
      </Field>
    </Form>
  )
}
