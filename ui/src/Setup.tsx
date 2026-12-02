import { useEffect, useRef, useState } from 'react'
import { api, type CameraDevice, type Config, type ConfigResponse, type MachineState, type Op, type PortInfo } from './api'

type Props = { cfg: ConfigResponse; machine: MachineState; onDone: (c: ConfigResponse) => void; onCancel?: () => void }

const STEPS = ['Laser', 'Camera', 'Material'] as const

export function Setup({ cfg, machine, onDone, onCancel }: Props) {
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
        {onCancel && <button className="ghost" onClick={onCancel}>Close</button>}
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
        {step === 2 && <MaterialStep draft={draft} setDraft={setDraft} />}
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

type StepProps = { draft: Config; setDraft: (c: Config) => void }

function LaserStep({ draft, setDraft, machine }: StepProps & { machine: MachineState }) {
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
      <label className="inline">
        Baud rate
        <select value={draft.baud} onChange={(e) => setDraft({ ...draft, baud: +e.target.value })}>
          {[115200, 250000, 230400, 57600].map((b) => <option key={b}>{b}</option>)}
        </select>
      </label>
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

function CameraStep({ draft, setDraft }: StepProps) {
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

function MaterialStep({ draft, setDraft }: StepProps) {
  const p = draft.preset
  const setOp = (k: 'cut' | 'score' | 'engrave', op: Op) => setDraft({ ...draft, preset: { ...p, [k]: op } })
  return (
    <div>
      <p className="hint">
        One material, one set of settings. These are starting values for 3 mm plywood on a 20 W diode. Run a small test
        cut once and adjust; after that you shouldn't need to touch them.
      </p>
      <label>
        Material name
        <input value={p.name} onChange={(e) => setDraft({ ...draft, preset: { ...p, name: e.target.value } })} />
      </label>
      <table className="ops">
        <thead>
          <tr><th /><th>Power %</th><th>Speed mm/min</th><th>Passes</th></tr>
        </thead>
        <tbody>
          <OpRow label="Cut" sub="red lines in SVGs" op={p.cut} set={(o) => setOp('cut', o)} />
          <OpRow label="Engrave lines" sub="other SVG lines" op={p.score} set={(o) => setOp('score', o)} />
          <OpRow label="Engrave image" sub="photos, PNG, JPG" op={p.engrave} set={(o) => setOp('engrave', o)} />
        </tbody>
      </table>
      <div className="grid2">
        <label className="check">
          <input type="checkbox" checked={p.airAssist} onChange={(e) => setDraft({ ...draft, preset: { ...p, airAssist: e.target.checked } })} />
          Air assist on during jobs (M8)
        </label>
        <label>
          Frame laser power %
          <input type="number" min={0} max={5} step={0.5} value={draft.frame.power}
            onChange={(e) => setDraft({ ...draft, frame: { ...draft.frame, power: +e.target.value } })} />
        </label>
      </div>
    </div>
  )
}

function OpRow({ label, sub, op, set }: { label: string; sub: string; op: Op; set: (o: Op) => void }) {
  return (
    <tr>
      <td><b>{label}</b><div className="muted small">{sub}</div></td>
      <td><input type="number" min={0} max={100} value={op.power} onChange={(e) => set({ ...op, power: +e.target.value })} /></td>
      <td><input type="number" min={10} max={20000} step={50} value={op.speed} onChange={(e) => set({ ...op, speed: +e.target.value })} /></td>
      <td><input type="number" min={1} max={20} value={op.passes} onChange={(e) => set({ ...op, passes: +e.target.value })} /></td>
    </tr>
  )
}
