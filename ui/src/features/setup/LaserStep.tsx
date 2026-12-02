import { useEffect, useState } from 'react'
import { api, type MachineState, type PortInfo } from '../../lib/api'
import type { DraftProps } from '../../lib/draft'
import {
  Badge, Button, Checkbox, Columns, Field, IconCheck, IconCircleDot, IconRefresh, Input, PickItem, PickList, Segmented, Select, Stack,
} from '../../components'
import { BedPreview } from './BedPreview'
import { useFresh } from './useFresh'
import './setup.css'

export function LaserStep({ draft, setDraft, machine }: DraftProps & { machine: MachineState }) {
  const [ports, setPorts] = useState<PortInfo[] | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [scanning, setScanning] = useState(false)
  const { fresh, note, mark } = useFresh()
  const refresh = () => {
    setScanning(true)
    setError('')
    return api.ports().then((r) => { setPorts(r.ports); mark(r.ports.map((p) => p.name)) }).catch((e) => setError(e.message)).finally(() => setScanning(false))
  }
  useEffect(() => { refresh() }, [])

  const connect = async (port: string) => {
    setBusy(port)
    setError('')
    try {
      await api.connect(port, draft.baud || 115200)
      setDraft({ ...draft, serialPort: port })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  const s = machine.settings ?? {}
  const selected = draft.serialPort
  const live = machine.connected && (machine.port === selected || (selected === 'sim' && machine.port === 'simulator'))
  const options: PortInfo[] = [...(ports ?? []), { name: 'sim', usb: false, likely: false, product: 'Simulator (no laser, for trying things out)' }]
  const watts = draft.laserWatts || 20

  return (
    <Columns gap={24} align="start">
      <Stack>
        <p className="hint">Plug the R2 into this computer with its USB cable and switch it on. It speaks GRBL over a USB serial port.</p>
        <div className="row">
          <h3>Serial ports</h3>
          <span className="grow" />
          {note && <span className={fresh.size ? 'ok small' : 'muted small'}>{note}</span>}
          <Button size="sm" icon={<IconRefresh size={15} />} disabled={scanning} onClick={refresh}>{scanning ? 'Scanning…' : 'Refresh'}</Button>
        </div>
        {ports === null && scanning && <p className="muted">Scanning…</p>}
        {ports?.length === 0 && <p className="muted">No USB serial port found. Check the cable and that the laser is on.</p>}
        <PickList>
          {options.map((p) => (
            <PickItem key={p.name} selected={selected === p.name} fresh={fresh.has(p.name)}>
              <div className="grow">
                <b>{p.name === 'sim' ? 'Simulator' : p.name}</b>
                {fresh.has(p.name) && <Badge tone="new">new</Badge>}
                {p.likely && <Badge tone="ok">looks like a laser</Badge>}
                <div className="muted small">{[p.product, p.vid && `USB ${p.vid}:${p.pid}`, p.serial].filter(Boolean).join(' · ')}</div>
              </div>
              <Button size="sm" variant={selected === p.name ? 'ghost' : 'default'} disabled={!!busy} onClick={() => connect(p.name)}>
                {busy === p.name ? 'Connecting…' : selected === p.name ? 'Reconnect' : 'Connect'}
              </Button>
            </PickItem>
          ))}
        </PickList>
        <Field label="Name" hint="Shown in the header instead of the serial port, followed by the laser model, e.g. “Ortur R2 (10W)”. Leave empty to show the port.">
          <Input value={draft.name ?? ''} maxLength={60} placeholder="Ortur R2" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </Field>
        <div className="row">
          <b>Laser model</b>
          <Segmented
            aria-label="Laser model"
            value={watts}
            options={[{ value: 10, label: '10 W' }, { value: 20, label: '20 W' }]}
            onChange={(w) => setDraft({ ...draft, laserWatts: w, bedWidth: 300, bedHeight: w === 10 ? 210 : 190 })}
          />
          <span className="muted small">work area 300 × {watts === 10 ? 210 : 190} mm</span>
        </div>
        <Field inline label="Baud rate">
          <Select value={draft.baud} onChange={(e) => setDraft({ ...draft, baud: +e.target.value })}>
            {[115200, 250000, 230400, 57600].map((b) => <option key={b}>{b}</option>)}
          </Select>
        </Field>
        <Checkbox
          checked={!!draft.autoHome}
          onChange={(e) => setDraft({ ...draft, autoHome: e.target.checked })}
          label="Home automatically after connecting"
          hint="Moves the head to the front-left corner as soon as the laser connects. Needs homing enabled ($22=1)."
        />
        {error && <p className="error">{error}</p>}
      </Stack>
      <div className="detect">
        <h3>What the laser reports</h3>
        {!selected ? (
          <p className="muted">Pick a serial port and connect. What the laser reports shows up here.</p>
        ) : !live ? (
          <p className="muted">{machine.message || 'Waiting for the laser to answer…'}</p>
        ) : (
          <table>
            <tbody>
              <Check label="Firmware" value={machine.version || '…'} ok={!!machine.version} />
              <Check label="Work area" value={s.$130 ? `${+s.$130} × ${+s.$131} mm` : '…'} ok={!!s.$130} />
              <Check label="Max power (S)" value={s.$30 ?? '…'} ok={!!s.$30} />
              <Check label="Laser mode ($32)" value={s.$32 === '1' ? 'on' : s.$32 ? 'off: run $32=1 before cutting' : '…'} ok={s.$32 === '1'} />
              <Check label="Homing ($22)" value={s.$22 === '1' ? 'enabled' : s.$22 ? 'disabled' : '…'} ok={s.$22 === '1'} />
              <Check label="State" value={machine.alarm || machine.status} ok={!machine.alarm} />
            </tbody>
          </table>
        )}
        {live && s.$130 && <BedPreview w={+s.$130} h={+s.$131} x={machine.wpos[0]} y={machine.wpos[1]} />}
      </div>
    </Columns>
  )
}

function Check({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <tr>
      <td className={ok ? 'ok' : 'warn'}>{ok ? <IconCheck size={16} aria-label="ok" /> : <IconCircleDot size={16} aria-label="check" />}</td>
      <td>{label}</td>
      <td>{value}</td>
    </tr>
  )
}
