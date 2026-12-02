import { useState } from 'react'
import { api, type Config, type ConfigResponse, type MachineState } from '../../lib/api'
import { Button, Card, Page, PageFooter, PageHeader, Stepper } from '../../components'
import { CameraStep } from './CameraStep'
import { LaserStep } from './LaserStep'

type Props = { cfg: ConfigResponse; machine: MachineState; onDone: (c: ConfigResponse) => void }

const STEPS = ['Laser', 'Camera'] as const

// First-run wizard: just enough to get a laser connected and a camera picked.
export function Setup({ cfg, machine, onDone }: Props) {
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState<Config>(cfg.config)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      onDone(await api.saveSetup(draft))
    } catch (e) {
      setError(String((e as Error).message))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Page>
      <PageHeader title="Set up your laser" />
      <Stepper steps={STEPS} current={step} onSelect={setStep} />
      <Card className="setup-body">
        {step === 0 && <LaserStep draft={draft} setDraft={setDraft} machine={machine} />}
        {step === 1 && <CameraStep draft={draft} setDraft={setDraft} />}
      </Card>
      {error && <p className="error">{error}</p>}
      <PageFooter>
        {step > 0 && <Button variant="ghost" onClick={() => setStep(step - 1)}>Back</Button>}
        <span className="grow" />
        {step < STEPS.length - 1 ? (
          <Button variant="primary" disabled={step === 0 && !draft.serialPort} onClick={() => setStep(step + 1)}>Next</Button>
        ) : (
          <Button variant="primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save and finish'}</Button>
        )}
      </PageFooter>
    </Page>
  )
}
