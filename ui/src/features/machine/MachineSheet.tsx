import { useEffect, useState } from 'react'
import { api, type CameraDevice, type Config, type ConfigResponse, type MachineState, type PortInfo } from '../../lib/api'
import { withSource } from '../../lib/calibration'
import {
  Button, cx, IconAdjustmentsHorizontal, IconCamera, IconCpu, IconPlugConnectedX, IconRefresh, IconUsb,
  Input, NumField, Segmented, Sheet,
} from '../../components'
import './machine.css'

type Props = {
  cfg: ConfigResponse; machine: MachineState
  firstRun: boolean
  onClose: () => void
  onSaved: (c: ConfigResponse) => void
  onSettings: (kind: 'device' | 'app') => void
  onCalibrate: () => void
  onNotify: (msg: string, error?: boolean) => void
}

type Draft = { cfg: Config }

export function MachineSheet({ cfg, machine, firstRun, onClose, onSaved, onSettings, onCalibrate, onNotify }: Props) {
  const [d, setD] = useState<Draft>({ cfg: cfg.config })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const dirty = JSON.stringify(d.cfg) !== JSON.stringify(cfg.config)
  const running = !!machine.program?.running

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const res = JSON.stringify(d.cfg) !== JSON.stringify(cfg.config) ? await api.saveSetup(d.cfg) : await api.config()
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
        <CameraColumn d={d} setD={setD} onCalibrate={dirty || firstRun ? undefined : onCalibrate} />
      </div>
      <div className="sheet-foot">
        {error && <span className="error small">{error}</span>}
        <span className="grow" />
        {dirty && <Button variant="ghost" onClick={() => setD({ cfg: cfg.config })}>Discard</Button>}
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
      <div className="toggle"><span>Frame laser power</span>
        <NumField aria-label="Frame laser power" unit="%" min={0} max={5} step={0.5} value={d.cfg.frame.power} className="narrow"
          onChange={(e) => setD({ ...d, cfg: { ...d.cfg, frame: { ...d.cfg.frame, power: e.target.valueAsNumber || 0 } } })} /></div>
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

function CameraColumn({ d, setD, onCalibrate }: ColProps & { onCalibrate?: () => void }) {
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
          <select className="bb-input" value={cam.device ?? ''} onChange={(e) => e.target.value && pick(withSource(cam, { device: e.target.value, url: '' }))}>
            <option value="">{cams.length ? 'Pick a camera' : 'No USB camera found'}</option>
            {cams.map((c) => <option key={c.path} value={c.path}>{c.name || c.path}</option>)}
          </select>
        </label>
      )}
      {shown === 'url' && (
        <label className="fl" style={{ marginTop: 10 }}>Camera URL
          <Input type="url" placeholder="http://camera.local/stream.mjpg" value={cam.url ?? ''}
            onChange={(e) => setD({ ...d, cfg: { ...d.cfg, camera: withSource(cam, { device: '', url: e.target.value }) } })}
            onBlur={() => cam.url && pick({ ...cam, device: '' })} />
        </label>
      )}
      {(cam.device || cam.url) && (
        <div className="row" style={{ marginTop: 10 }}>
          <Button size="sm" disabled={!onCalibrate} onClick={onCalibrate}>{cam.calibrations?.length ? 'Calibration profiles…' : 'Calibrate camera…'}</Button>
          {!onCalibrate && <span className="small muted">Save first.</span>}
        </div>
      )}
    </div>
  )
}
