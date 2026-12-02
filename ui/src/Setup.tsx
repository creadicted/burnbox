import { useEffect, useRef, useState } from 'react'
import { api, type CameraDevice, type Config, type ConfigResponse, type MachineState, type PortInfo } from './api'

type Props = { cfg: ConfigResponse; machine: MachineState; onDone: (c: ConfigResponse) => void }

const STEPS = ['Laser', 'Camera'] as const

export function Setup({ cfg, machine, onDone }: Props) {
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState<Config>(cfg.config)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async () => {
    setSaving(true)
    setError('')
    try {
      const res = await api.saveSetup(draft)
      onDone(res)
    } catch (e) {
      setError(String((e as Error).message))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="setup">
      <header className="setup-head">
        <h1>Set up your laser</h1>
      </header>
      <ol className="steps">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''} onClick={() => i < step && setStep(i)}>
            <span>{i < step ? '✓' : i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      <section className="card setup-body">
        {step === 0 && <LaserStep draft={draft} setDraft={setDraft} machine={machine} />}
        {step === 1 && <CameraStep draft={draft} setDraft={setDraft} />}
      </section>
      {error && <p className="error">{error}</p>}
      <footer className="setup-foot">
        {step > 0 && <button className="ghost" onClick={() => setStep(step - 1)}>Back</button>}
        <span className="grow" />
        {step < STEPS.length - 1 ? (
          <button className="primary" disabled={step === 0 && !draft.serialPort} onClick={() => setStep(step + 1)}>
            Next
          </button>
        ) : (
          <button className="primary" disabled={saving} onClick={save}>
            {saving ? 'Saving…' : 'Save and finish'}
          </button>
        )}
      </footer>
    </div>
  )
}

// Remembers which devices were listed before, so a refresh can highlight new ones.
function useFresh() {
  const known = useRef<Set<string> | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [note, setNote] = useState('')
  const mark = (keys: string[]) => {
    const prev = known.current
    const added = prev ? keys.filter((k) => !prev.has(k)) : []
    setFresh(new Set(added))
    setNote(prev ? (added.length ? `${added.length} new found` : 'No new devices') : '')
    known.current = new Set(keys)
  }
  return { fresh, note, mark }
}

export type StepProps = { draft: Config; setDraft: (c: Config) => void }

export function LaserStep({ draft, setDraft, machine }: StepProps & { machine: MachineState }) {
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

  return (
    <div className="split">
    <div>
      <p className="hint">
        Plug the R2 into this computer with its USB cable and switch it on. It speaks GRBL over a USB serial port.
      </p>
      <div className="row">
        <h3>Serial ports</h3>
        <span className="grow" />
        {note && <span className={fresh.size ? 'ok small' : 'muted small'}>{note}</span>}
        <button className="small" disabled={scanning} onClick={refresh}>{scanning ? 'Scanning…' : '⟳ Refresh'}</button>
      </div>
      {ports === null && scanning && <p className="muted">Scanning…</p>}
      {ports?.length === 0 && <p className="muted">No USB serial port found. Check the cable and that the laser is on.</p>}
      <ul className="pick">
        {options.map((p) => (
          <li key={p.name} className={(selected === p.name ? 'sel' : '') + (fresh.has(p.name) ? ' fresh' : '')}>
            <div className="grow">
              <b>{p.name === 'sim' ? 'Simulator' : p.name}</b>
              {fresh.has(p.name) && <span className="badge new">new</span>}
              {p.likely && <span className="badge ok">looks like a laser</span>}
              <div className="muted small">
                {[p.product, p.vid && `USB ${p.vid}:${p.pid}`, p.serial].filter(Boolean).join(' · ')}
              </div>
            </div>
            <button className={selected === p.name ? 'ghost small' : 'small'} disabled={!!busy} onClick={() => connect(p.name)}>
              {busy === p.name ? 'Connecting…' : selected === p.name ? 'Reconnect' : 'Connect'}
            </button>
          </li>
        ))}
      </ul>
      <label>
        Name
        <input value={draft.name ?? ''} maxLength={60} placeholder="Ortur R2"
          onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      </label>
      <p className="muted small">Shown in the header instead of the serial port, followed by the laser model, e.g. “Ortur R2 (10W)”. Leave empty to show the port.</p>
      <div className="row">
        <b>Laser model</b>
        <div className="seg">
          {([10, 20] as const).map((w) => (
            <button key={w} className={(draft.laserWatts || 20) === w ? 'on' : ''}
              onClick={() => setDraft({ ...draft, laserWatts: w, bedWidth: 300, bedHeight: w === 10 ? 210 : 190 })}>
              {w} W
            </button>
          ))}
        </div>
        <span className="muted small">work area 300 × {(draft.laserWatts || 20) === 10 ? 210 : 190} mm</span>
      </div>
      <label className="inline">
        Baud rate
        <select value={draft.baud} onChange={(e) => setDraft({ ...draft, baud: +e.target.value })}>
          {[115200, 250000, 230400, 57600].map((b) => <option key={b}>{b}</option>)}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={!!draft.autoHome} onChange={(e) => setDraft({ ...draft, autoHome: e.target.checked })} />
        Home automatically after connecting
      </label>
      <p className="muted small">Moves the head to the front-left corner as soon as the laser connects. Needs homing enabled ($22=1).</p>
      {error && <p className="error">{error}</p>}
    </div>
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
    </div>
  )
}

function BedPreview({ w, h, x, y }: { w: number; h: number; x: number; y: number }) {
  const cx = Math.min(Math.max(x, 0), w)
  const cy = Math.min(Math.max(y, 0), h)
  return (
    <div className="bed-preview">
      <svg viewBox={`-6 -6 ${w + 12} ${h + 12}`} role="img" aria-label="Work area preview">
        <rect x={0} y={0} width={w} height={h} className="bed" />
        <g transform={`translate(0 ${h}) scale(1 -1)`}>
          <line x1={cx} y1={0} x2={cx} y2={h} className="xhair" />
          <line x1={0} y1={cy} x2={w} y2={cy} className="xhair" />
          <circle cx={cx} cy={cy} r={Math.max(w, h) / 60} className="head" />
        </g>
      </svg>
      <div className="muted small">Work area {w} × {h} mm · head at X{x.toFixed(1)} Y{y.toFixed(1)}</div>
    </div>
  )
}

function Check({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <tr>
      <td className={ok ? 'ok' : 'warn'}>{ok ? '✓' : '•'}</td>
      <td>{label}</td>
      <td>{value}</td>
    </tr>
  )
}

export function CameraStep({ draft, setDraft }: StepProps) {
  const [cams, setCams] = useState<CameraDevice[] | null>(null)
  const [stamp, setStamp] = useState(0)
  const [failed, setFailed] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [showInternal, setShowInternal] = useState(false)
  const { fresh, note, mark } = useFresh()
  const refresh = () => {
    setScanning(true)
    return api.ports().then((r) => { setCams(r.cameras); mark(r.cameras.map((c) => c.path)) }).catch(() => {}).finally(() => setScanning(false))
  }
  useEffect(() => { refresh() }, [])
  const cam = draft.camera ?? {}
  const hiddenCount = cams?.filter((c) => c.internal).length ?? 0
  const visible = showInternal ? cams : cams?.filter((c) => !c.internal)
  const pick = async (c: Config['camera']) => {
    setDraft({ ...draft, camera: c })
    setFailed(false)
    await api.previewCamera(c)
    setStamp(Date.now())
  }
  return (
    <div className="split">
    <div>
      <p className="hint">
        Pick the camera that watches the bed. A USB camera (the R2's built-in one, if it shows up over USB, or a webcam)
        is streamed by this box. You can also paste the URL of any network camera.
      </p>
      <div className="row">
        <h3>Cameras</h3>
        <span className="grow" />
        {note && <span className={fresh.size ? 'ok small' : 'muted small'}>{note}</span>}
        <button className="small" disabled={scanning} onClick={refresh}>{scanning ? 'Scanning…' : '⟳ Refresh'}</button>
      </div>
      <ul className="pick">
        {visible?.map((c) => (
          <li key={c.path} className={(cam.device === c.path ? 'sel' : '') + (fresh.has(c.path) ? ' fresh' : '')}>
            <div className="grow">
              <b>{c.name || c.path}</b>
              {fresh.has(c.path) && <span className="badge new">new</span>}
              {c.usb && <span className="badge">USB</span>}
              {c.internal && <span className="badge">built-in</span>}
              <div className="muted small">{c.path}</div>
            </div>
            <button className="small" onClick={() => pick({ ...cam, device: c.path, url: '' })}>Use</button>
          </li>
        ))}
        {visible?.length === 0 && <li className="muted">No camera found. Check the cable, then Refresh.</li>}
        <li className={!cam.device && !cam.url ? 'sel' : ''}>
          <div className="grow"><b>No camera</b></div>
          <button className="small ghost" onClick={() => pick({})}>Use</button>
        </li>
      </ul>
      {hiddenCount > 0 && (
        <button className="ghost small" onClick={() => setShowInternal(!showInternal)}>
          {showInternal ? 'Hide' : 'Show'} {hiddenCount} built-in video device{hiddenCount === 1 ? '' : 's'}
        </button>
      )}
      <label>
        Or a camera URL
        <input
          placeholder="http://camera.local/stream.mjpg"
          value={cam.url ?? ''}
          onChange={(e) => setDraft({ ...draft, camera: { ...cam, device: '', url: e.target.value } })}
        />
      </label>
    </div>
    <div className="cam-preview">
      <h3>Preview</h3>
      {!(cam.device || cam.url) ? (
        <p className="muted">Pick a camera to see its picture here.</p>
      ) : (
        <>
          {failed ? (
            <p className="error">No picture. Check the device or URL (and that ffmpeg is installed for USB cameras).</p>
          ) : (
            <img key={stamp} src={cam.device ? `/api/camera/stream?t=${stamp}` : cam.url} onError={() => setFailed(true)} alt="camera preview" />
          )}
        </>
      )}
    </div>
    </div>
  )
}
