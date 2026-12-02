import type { ConfigResponse, MachineState } from '../../lib/api'
import { IconCpu, IconEye, IconMaximize, IconBolt, IconPlug, IconWind } from '../../components'
import { Version } from '../version/Version'

export function StatusBar({ cfg, machine }: { cfg: ConfigResponse; machine: MachineState }) {
  const fw = machine.version?.replace(/^Grbl\s*/i, '').split(/[\s[]/)[0]
  const air = !!machine.program?.running && cfg.preset.airAssist
  return (
    <footer className="statusbar">
      <span><IconCpu size={14} />GRBL <b>{fw || '–'}</b></span>
      <span><IconPlug size={14} /><b>{machine.connected ? (machine.port || '–') : 'not connected'}</b></span>
      <span><IconMaximize size={14} /><b>{cfg.bedWidth} × {cfg.bedHeight}</b> mm</span>
      <span title="Current laser power command (S)"><IconBolt size={14} /><b>S{Math.round(machine.spindle)}</b></span>
      <span title={cfg.preset.airAssist ? 'Air assist switches on during jobs' : 'Air assist is off for this material'}><IconWind size={14} />Air <b>{air ? 'on' : cfg.preset.airAssist ? 'auto' : 'off'}</b></span>
      <span className="grow statusfill" />
      <Version />
      <span className="last" title="Browsers connected to this Burnbox"><IconEye size={14} />{machine.watchers} watching</span>
    </footer>
  )
}
