import { useState } from 'react'
import { api, type MachineState, type Point } from '../../lib/api'
import { Button, Card, IconArrowDown, IconArrowLeft, IconArrowRight, IconArrowUp, Select } from '../../components'

export function MachineCard({ pos, m, act, disabled }: { pos: Point; m: MachineState; act: (f: () => Promise<unknown>) => void; disabled: boolean }) {
  const [step, setStep] = useState(10)
  const jog = (dx: number, dy: number) => act(() => api.jog({ dx: dx * step, dy: dy * step, feed: 3000 }))
  return (
    <Card className="machine">
      <div className="row">
        <span className="mono">X {pos.x.toFixed(1)}</span>
        <span className="mono">Y {pos.y.toFixed(1)}</span>
        <span className="grow" />
        <Button variant="ghost" size="sm" disabled={!m.connected || disabled} onClick={() => act(api.home)}>Home</Button>
        <Button variant="ghost" size="sm" disabled={!m.connected} onClick={() => act(api.unlock)}>Unlock</Button>
      </div>
      <div className="jog">
        <span />
        <Button aria-label="Jog back" disabled={disabled} onClick={() => jog(0, 1)}><IconArrowUp size={20} /></Button>
        <span />
        <Button aria-label="Jog left" disabled={disabled} onClick={() => jog(-1, 0)}><IconArrowLeft size={20} /></Button>
        <Select aria-label="Jog distance" className="jog-step" value={step} onChange={(e) => setStep(+e.target.value)}>
          {[1, 10, 50].map((s) => <option key={s} value={s}>{s} mm</option>)}
        </Select>
        <Button aria-label="Jog right" disabled={disabled} onClick={() => jog(1, 0)}><IconArrowRight size={20} /></Button>
        <span />
        <Button aria-label="Jog front" disabled={disabled} onClick={() => jog(0, -1)}><IconArrowDown size={20} /></Button>
        <span />
      </div>
    </Card>
  )
}
