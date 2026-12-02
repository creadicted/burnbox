import type { MachineState } from '../../lib/api'
import { Pill, type PillProps } from '../../components'

/** Connection / GRBL state of the laser as a coloured pill, with the device name once connected. */
export function MachineStatus({ m, name, watts }: { m: MachineState; name?: string; watts: number }) {
  const s = !m.connected ? 'Offline' : m.status.split(':')[0]
  const tone: NonNullable<PillProps['tone']> = !m.connected ? 'off' : s === 'Idle' ? 'ok' : s === 'Run' || s === 'Jog' || s === 'Home' ? 'run' : s === 'Hold' ? 'hold' : 'alarm'
  return (
    <Pill tone={tone}>
      {s}
      {m.connected && (
        <span className="muted"> · <b className="dev-name">{name?.replace(/\s*\(\d+\s*W\)\s*$/i, '') || m.port}</b> <span className="dev-watts">({watts}W)</span></span>
      )}
    </Pill>
  )
}
