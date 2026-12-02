import { useEffect, useState } from 'react'
import { api, type CameraDevice, type Config, type ConfigResponse, type MachineState, type Op, type Preset, type PortInfo } from '../../lib/api'
import { prefsOf, speedFromUnit, speedInput, speedToUnit } from '../../lib/prefs'
import {
  Button, cx, IconAdjustmentsHorizontal, IconBook, IconCamera, IconCpu, IconPlugConnectedX, IconRefresh, IconTestPipe, IconUsb,
  Input, NumField, Segmented, Sheet, Switch,
} from '../../components'
import './machine.css'

type Props = {
  cfg: ConfigResponse; machine: MachineState
  firstRun: boolean
  onClose: () => void
  onSaved: (c: ConfigResponse) => void
  onSettings: (kind: 'device' | 'app') => void
  onGuide: (tab: 'basics' | 'grid') => void
  onNotify: (msg: string, error?: boolean) => void
}

type Draft = { cfg: Config; preset: Preset }

export function MachineSheet({ cfg, machine, firstRun, onClose, onSaved, onSettings, onGuide, onNotify }: Props) {
  const [d, setD] = useState<Draft>({ cfg: cfg.config, preset: cfg.config.preset })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const dirty = JSON.stringify(d.cfg) !== JSON.stringify(cfg.config) || JSON.stringify(d.preset) !== JSON.stringify(cfg.config.preset)
  const running = !!machine.program?.running

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      if (JSON.stringify(d.preset) !== JSON.stringify(cfg.config.preset)) await api.savePreset(d.preset)
      const res = JSON.stringify(d.cfg) !== JSON.stringify(cfg.config) ? await api.saveSetup({ ...d.cfg, preset: d.preset }) : await api.config()
      onSaved(res)
      onNotify('Saved')
      if (!firstRun) onClose()
      else if (res.setUp) onClose()
    } catch (e) { setError((e as Error).message) } finally { setSaving(false) }
  }

  return (
    <Sheet title={firstRun ? 'Set up your laser' : 'Machine'} onClose={() => { if (!firstRun || cfg.setUp) onClose() }}
      actions={<>
        <Button size="sm" variant="ghost" icon={<IconAdjustmentsHorizontal size={14} />} onClick={() => onSettings('device')}>Device settings</Button>
        <Button size="sm" variant="ghost" onClick={() => onSettings('app')}>Preferences</Button>
      </>}>
      <div className="cols">
        <LaserColumn d={d} setD={setD} machine={machine} running={running} onNotify={onNotify} />
        <CameraColumn d={d} setD={setD} />
        <MaterialColumn d={d} setD={setD} unit={prefsOf(d.cfg).speedUnit} onGuide={onGuide} />
      </div>
      <div className="sheet-foot">
        {error && <span className="error small">{error}</span>}
        <span className="grow" />
        {dirty && <Button variant="ghost" onClick={() => setD({ cfg: cfg.config, preset: cfg.config.preset })}>Discard</Button>}
        <Button variant="primary" disabled={!dirty || saving || !d.cfg.serialPort} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
      </div>
    </Sheet>
  )
}

type ColProps = { d: Draft; setD: (d: Draft) => void }

function LaserColumn({ d, setD, machine: m, running, onNotify }: ColProps & { machine: MachineState; running: boolean; onNotify: Props['onNotify'] }) {
  const [ports, setPorts] = useState<PortInfo[] | null>(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [scanning, setScanning] = useState(false)
  const refresh = () => {
    setScanning(true)
    return api.ports().then((r) => setPorts(r.ports)).catch((e) => setErr(e.message)).finally(() => setScanning(false))
  }
  useEffect(() => { refresh() }, [])
  const selected = d.cfg.serialPort
  const live = m.connected && (m.port === selected || (selected === 'sim' && m.port === 'simulator'))
  const connect = async (port: string) => {
    setBusy(port); setErr('')
    try { await api.connect(port, d.cfg.baud || 115200); setD({ ...d, cfg: { ...d.cfg, serialPort: port } }) } catch (e) { setErr((e as Error).message) } finally { setBusy('') }
  }
  const disconnect = async () => { setBusy('x'); try { await api.disconnect(); onNotify('Disconnected') } catch (e) { setErr((e as Error).message) } finally { setBusy('') } }
  const options: PortInfo[] = [...(ports ?? []), { name: 'sim', usb: false, likely: false, product: 'Simulator, no laser' }]
  const s = m.settings ?? {}
  const watts = d.cfg.laserWatts || 20
  const fix = async (key: string) => { setBusy(key); setErr(''); try { await api.setGrbl(key, '1') } catch (e) { setErr((e as Error).message) } finally { setBusy('') } }
  const tiles: { k: string; label: string; value: string; ok: boolean; fix?: string; why?: string }[] = live ? [
    { k: 'fw', label: 'Firmware', value: m.version || '…', ok: !!m.version },
    { k: 'area', label: 'Work area', value: s.$130 ? `${+s.$130} × ${+s.$131}` : '…', ok: !!s.$130 },
    { k: '30', label: 'Max power $30', value: s.$30 ?? '…', ok: !!s.$30 },
    { k: '32', label: 'Laser mode $32', value: s.$32 === '1' ? 'on' : s.$32 ? 'off' : '…', ok: s.$32 === '1', fix: '$32', why: 'Without laser mode the beam stays on at corners.' },
    { k: '22', label: 'Homing $22', value: s.$22 === '1' ? 'on' : s.$22 ? 'off' : '…', ok: s.$22 === '1', fix: '$22', why: 'Needed so positions are known.' },
    { k: 'st', label: 'State', value: m.alarm ? 'alarm' : m.status, ok: !m.alarm },
  ] : []
  return (
    <div className="col">
      <h4><IconUsb size={16} />Laser</h4>
      <p className="sub">Plug the R2 in with its USB cable and switch it on.</p>
      {ports?.length === 0 && <p className="muted small">No USB serial port found. Check the cable.</p>}
      {options.map((p) => {
        const sel = selected === p.name
        return (
          <div key={p.name} className={cx('port', sel && live && 'sel')}>
            <IconCpu size={18} className="muted" />
            <div className="grow" style={{ minWidth: 0 }}>
              <div className="n ellipsis">{p.name === 'sim' ? 'Simulator' : p.name}{p.likely && <span className="ok small"> · looks like a laser</span>}</div>
              <div className="s ellipsis">{[p.product, p.vid && `USB ${p.vid}:${p.pid}`].filter(Boolean).join(' · ') || 'serial port'}</div>
            </div>
            {sel && live
              ? <Button size="sm" variant="ghost" icon={<IconPlugConnectedX size={14} />} disabled={!!busy || running} onClick={disconnect}>Disconnect</Button>
              : <Button size="sm" disabled={!!busy || running} onClick={() => connect(p.name)}>{busy === p.name ? 'Connecting…' : sel ? 'Reconnect' : 'Connect'}</Button>}
          </div>
        )
      })}
      <div className="row" style={{ marginTop: 6 }}>
        <Button size="sm" variant="ghost" icon={<IconRefresh size={14} />} disabled={scanning} onClick={refresh}>{scanning ? 'Scanning…' : 'Refresh ports'}</Button>
        <span className="grow" />
        <Segmented aria-label="Laser model" value={watts} options={[{ value: 10, label: '10 W' }, { value: 20, label: '20 W' }]}
          onChange={(w) => setD({ ...d, cfg: { ...d.cfg, laserWatts: w, bedWidth: 300, bedHeight: w === 10 ? 210 : 190 } })} />
      </div>
      <label className="fl">Name<Input value={d.cfg.name ?? ''} maxLength={60} placeholder="Ortur R2" onChange={(e) => setD({ ...d, cfg: { ...d.cfg, name: e.target.value } })} /></label>
      {err && <p className="error small">{err}</p>}
      {tiles.length > 0 ? (
        <div className="checks">
          {tiles.map((t) => (
            <div key={t.k} className={cx(!t.ok && 'bad')}>
              <small>{t.label}</small>
              <b>{t.value}</b>
              {!t.ok && t.fix && (
                <div className="fixrow"><span>{t.why}</span>
                  <Button size="sm" disabled={running || !!busy} onClick={() => fix(t.fix!)}>Fix: send <code>{t.fix}=1</code></Button></div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="muted small" style={{ marginTop: 12 }}>{selected ? (m.message || 'Waiting for the laser to answer…') : 'Pick a port and connect. What the laser reports shows up here.'}</p>
      )}
    </div>
  )
}

function CameraColumn({ d, setD }: ColProps) {
  const [cams, setCams] = useState<CameraDevice[]>([])
  const [stamp, setStamp] = useState(0)
  const [failed, setFailed] = useState(false)
  const cam = d.cfg.camera ?? {}
  const mode = cam.device ? 'usb' : cam.url ? 'url' : 'none'
  const [forced, setForced] = useState<'usb' | 'url' | 'none' | null>(null)
  const shown = forced ?? mode
  useEffect(() => { api.ports().then((r) => setCams(r.cameras.filter((c) => !c.internal))).catch(() => {}) }, [])
  const pick = async (c: Config['camera']) => {
    setD({ ...d, cfg: { ...d.cfg, camera: c } })
    setFailed(false)
    try { await api.previewCamera(c) } catch { /* shown by the preview */ }
    setStamp(Date.now())
  }
  return (
    <div className="col">
      <h4><IconCamera size={16} />Camera</h4>
      <p className="sub">Shows the bed under the job (C key).</p>
      <div className="cam">
        {shown === 'none' || (!cam.device && !cam.url) ? <span className="muted small">No camera</span>
          : failed ? <span className="error small">No picture. Check the device or URL (USB cameras need ffmpeg).</span>
          : <img key={stamp} src={cam.device ? `/api/camera/stream?t=${stamp}` : cam.url} alt="camera preview" onError={() => setFailed(true)} />}
      </div>
      <Segmented aria-label="Camera source" value={shown} options={[{ value: 'usb', label: 'USB' }, { value: 'url', label: 'Network URL' }, { value: 'none', label: 'None' }]}
        onChange={(v) => { setForced(v); if (v === 'none') pick({}) }} />
      {shown === 'usb' && (
        <label className="fl" style={{ marginTop: 10 }}>Device
          <select className="bb-input" value={cam.device ?? ''} onChange={(e) => e.target.value && pick({ ...cam, device: e.target.value, url: '' })}>
            <option value="">{cams.length ? 'Pick a camera' : 'No USB camera found'}</option>
            {cams.map((c) => <option key={c.path} value={c.path}>{c.name || c.path}</option>)}
          </select>
        </label>
      )}
      {shown === 'url' && (
        <label className="fl" style={{ marginTop: 10 }}>Camera URL
          <Input type="url" placeholder="http://camera.local/stream.mjpg" value={cam.url ?? ''}
            onChange={(e) => setD({ ...d, cfg: { ...d.cfg, camera: { ...cam, device: '', url: e.target.value } } })}
            onBlur={() => cam.url && pick({ ...cam, device: '' })} />
        </label>
      )}
    </div>
  )
}

function MaterialColumn({ d, setD, unit, onGuide }: ColProps & { unit: ReturnType<typeof prefsOf>['speedUnit']; onGuide: Props['onGuide'] }) {
  const p = d.preset
  const set = (k: 'cut' | 'score' | 'engrave', o: Op) => setD({ ...d, preset: { ...p, [k]: o } })
  const lim = speedInput(unit)
  const rows: { k: 'cut' | 'score' | 'engrave'; label: string }[] = [{ k: 'cut', label: 'Cut' }, { k: 'score', label: 'Engrave lines' }, { k: 'engrave', label: 'Engrave image' }]
  return (
    <div className="col">
      <h4><IconAdjustmentsHorizontal size={16} />Material</h4>
      <p className="sub">Starting values for a 20 W diode. A 10 W laser needs lower speeds.</p>
      <label className="fl">Name<Input value={p.name} readOnly title="Rename by creating a new preset in the material picker" /></label>
      <table className="mat">
        <thead><tr><th /><th>Power %</th><th>Speed {unit}</th><th>Passes</th></tr></thead>
        <tbody>
          {rows.map(({ k, label }) => {
            const o = p[k]
            return (
              <tr key={k} className={cx(o.off && 'off')}>
                <td><label className="usebox"><input type="checkbox" checked={!o.off} aria-label={`Use ${label}`} onChange={(e) => set(k, { ...o, off: !e.target.checked })} />{label}</label></td>
                <td><NumField aria-label={`${label} power`} min={0} max={100} disabled={o.off} value={o.power} onChange={(e) => set(k, { ...o, power: e.target.valueAsNumber || 0 })} /></td>
                <td><NumField aria-label={`${label} speed`} {...lim} disabled={o.off} value={speedToUnit(o.speed, unit)} onChange={(e) => set(k, { ...o, speed: speedFromUnit(e.target.valueAsNumber || 0, unit) })} /></td>
                <td><NumField aria-label={`${label} passes`} min={1} max={20} step={1} disabled={o.off} value={o.passes} onChange={(e) => set(k, { ...o, passes: Math.round(e.target.valueAsNumber) || 1 })} /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <div className="toggle"><Switch label="Air assist on during jobs" checked={p.airAssist} onChange={(e) => setD({ ...d, preset: { ...p, airAssist: e.target.checked } })} /></div>
      <div className="toggle"><span>Line interval</span>
        <NumField aria-label="Line interval" unit="mm" min={0.03} max={1} step={0.01} value={p.lineInterval} className="narrow"
          onChange={(e) => setD({ ...d, preset: { ...p, lineInterval: e.target.valueAsNumber || 0.1 } })} /></div>
      <div className="toggle"><span>Overscan</span>
        <NumField aria-label="Overscan" unit="mm" min={0} max={20} step={0.5} value={p.overscan} className="narrow"
          onChange={(e) => setD({ ...d, preset: { ...p, overscan: e.target.valueAsNumber || 0 } })} /></div>
      <div className="toggle"><span>Frame laser power</span>
        <NumField aria-label="Frame laser power" unit="%" min={0} max={5} step={0.5} value={d.cfg.frame.power} className="narrow"
          onChange={(e) => setD({ ...d, cfg: { ...d.cfg, frame: { ...d.cfg.frame, power: e.target.valueAsNumber || 0 } } })} /></div>
      <div className="row" style={{ marginTop: 12 }}>
        <Button size="sm" icon={<IconBook size={14} />} onClick={() => onGuide('basics')}>Settings guide</Button>
        <Button size="sm" icon={<IconTestPipe size={14} />} onClick={() => onGuide('grid')}>Test grid</Button>
      </div>
    </div>
  )
}
