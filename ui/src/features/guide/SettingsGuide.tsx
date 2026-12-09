import { useEffect, useState } from 'react'
import { api, type AxisSpec, type ConfigResponse, type CustomSpec, type GridSection, type Job, type MachineState, type SpeedUnit, type TestGrid } from '../../lib/api'
import { Button, Segmented, Select, Sheet } from '../../components'
import { fmtSpeed } from '../../lib/format'
import { prefsOf, speedFromUnit, speedInput, speedToUnit } from '../../lib/prefs'
import { CommitField } from '../workspace/CommitField'
import { FIX, NEVER, SET, energy, level, woodBurn } from './data'
import { EnergySvg, IntervalSvg, OverscanSvg } from './Illustrations'
import './guide.css'

export type GuideTab = 'basics' | 'start' | 'grid' | 'fix'
export type GuideProps = {
  cfg: ConfigResponse; machine: MachineState; job: Job | null; initialTab?: GuideTab
  /** Setting to show first, like 'Power' or '$32'. */
  initialSetting?: string
  onClose: () => void; onCfg: (c: ConfigResponse) => void; onJob: (j: Job) => void; onNotify: (msg: string) => void
}

const TABS: { id: GuideTab; label: string }[] = [
  { id: 'basics', label: 'Basics' }, { id: 'start', label: 'Starting values' }, { id: 'grid', label: 'Test grid' }, { id: 'fix', label: 'Fix problems' },
]

type Shared = GuideProps & { busy: boolean }

export function SettingsGuide(props: GuideProps) {
  const [tab, setTab] = useState<GuideTab>(props.initialTab ?? 'basics')
  const busy = !!props.machine.program?.running
  const shared: Shared = { ...props, busy }
  const tabs = (
    <div className="guide-tabs" role="tablist">
      {TABS.map((t, i) => (
        <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}><i>{i + 1}</i>{t.label}</button>
      ))}
    </div>
  )
  return (
    <Sheet wide title="Settings guide" actions={tabs} onClose={props.onClose}>
      {tab === 'basics' && <Basics {...shared} />}
      {tab === 'start' && <Start {...shared} />}
      {tab === 'grid' && <Grid {...shared} />}
      {tab === 'fix' && <Fix />}
    </Sheet>
  )
}

const keyOf = (s: string | undefined) => SET.find((x) => x[0] === s || x[1].toLowerCase() === s?.toLowerCase())?.[0] ?? 'power'

function Basics({ cfg, machine, busy, initialSetting, onCfg, onNotify }: Shared) {
  const [sel, setSel] = useState(keyOf(initialSetting))
  const p = cfg.preset
  const [sim, setSim] = useState({ p: p.cut.power, v: p.cut.speed, n: p.cut.passes })
  const [iv, setIv] = useState(p.lineInterval)
  const [err, setErr] = useState('')
  const it = SET.find((x) => x[0] === sel)!
  const [, title, unit, range, desc, la, a, lb, b, ill] = it
  const plywood = p.name.toLowerCase().startsWith('plywood')
  const e = energy(sim.p, sim.v, sim.n)
  const live = machine.settings?.[sel]

  const current: Record<string, string> = {
    power: `Cut ${p.cut.power} %, engrave lines ${p.score.power} %, engrave image ${p.engrave.power} %`,
    speed: `Cut ${p.cut.speed}, engrave lines ${p.score.speed}, engrave image ${p.engrave.speed} mm/min`,
    passes: `Cut ${p.cut.passes}×, engrave lines ${p.score.passes}×, engrave image ${p.engrave.passes}×`,
    interval: `${p.lineInterval} mm`, overscan: `${p.overscan} mm`, air: p.airAssist ? 'On' : 'Off', frame: `${cfg.config.frame.power} %`,
  }
  const fix = async (key: string) => {
    setErr('')
    try { await api.setGrbl(key, '1'); onNotify(`${key}=1 sent`); onCfg(await api.config()) } catch (x) { setErr((x as Error).message) }
  }
  const section = (k: string) => SET.filter((x) => (k === 'm' ? !x[0].startsWith('$') : x[0].startsWith('$')))
  const navBtn = (x: (typeof SET)[number]) => (
    <button key={x[0]} className={x[0] === sel ? 'on' : ''} onClick={() => setSel(x[0])}>{x[1]}<em>{x[2]}</em></button>
  )

  return (
    <div className="gb">
      <div className="gnav">
        <small>Material</small>{section('m').map(navBtn)}
        <small>Machine</small>{section('x').map(navBtn)}
      </div>
      <div className="gd">
        <h4>{title}</h4>
        <div className="rng">Typical on the R2 <b>{range}</b></div>
        {current[sel] && <div className="rng">{p.name}: <b>{current[sel]}</b></div>}
        {sel.startsWith('$') && <div className="rng">On your laser <b>{live ?? 'unknown'}</b></div>}
        <p>{desc}</p>
        <div className="ab"><div><small>{la}</small>{a}</div><div><small>{lb}</small>{b}</div></div>
        {(sel === '$32' || sel === '$22') && live !== '1' && (
          <div className="guide-fix">
            <Button variant="primary" disabled={!machine.connected || busy} onClick={() => fix(sel)}>Set {sel} to 1</Button>
            {!machine.connected && <span className="muted">Connect the laser first.</span>}
          </div>
        )}
        {err && <p className="error small">{err}</p>}
        {ill === 'energy' && (plywood ? (
          <div className="sim">
            <div><EnergySvg power={sim.p} speed={sim.v} passes={sim.n} /></div>
            <div>
              <div className="verdict">{level(sim.p, sim.v, sim.n)}<small>{e.toFixed(2)} J/mm relative</small></div>
              <label className="sl">Power<span>{sim.p} %</span><input type="range" min={5} max={100} step={5} value={sim.p} onChange={(ev) => setSim({ ...sim, p: +ev.target.value })} /></label>
              <label className="sl">Speed<span>{sim.v} mm/min</span><input type="range" min={100} max={6000} step={50} value={sim.v} onChange={(ev) => setSim({ ...sim, v: +ev.target.value })} /></label>
              <label className="sl">Passes<span>{sim.n}×</span><input type="range" min={1} max={4} value={sim.n} onChange={(ev) => setSim({ ...sim, n: +ev.target.value })} /></label>
              <div className="sim-presets">
                <Button onClick={() => setSim({ p: 35, v: 3000, n: 1 })}>Engrave</Button>
                <Button onClick={() => setSim({ p: 100, v: 300, n: 2 })}>Cut 3 mm</Button>
              </div>
            </div>
          </div>
        ) : (
          <p className="guide-note">The simulator is a rough model of 3 mm plywood, so it is only shown for plywood materials. Pick one in the material menu to try it.</p>
        ))}
        {ill === 'interval' && (
          <div className="sim">
            <div><IntervalSvg interval={iv} /></div>
            <div>
              <div className="verdict">{Math.round(25.4 / iv)} lines per inch<small>time {(0.1 / iv).toFixed(2)}× of 0.1 mm</small></div>
              <label className="sl">Interval<span>{iv.toFixed(2)} mm</span><input type="range" min={0.05} max={0.2} step={0.01} value={iv} onChange={(ev) => setIv(+ev.target.value)} /></label>
            </div>
          </div>
        )}
        {ill === 'overscan' && (
          <div className="sim">
            <div><OverscanSvg /></div>
            <div><div className="verdict">{p.overscan} mm each side<small>blue: speeding up and slowing down, laser off</small></div></div>
          </div>
        )}
        <span hidden>{unit}</span>
      </div>
    </div>
  )
}

const opText = (o: { power: number; speed: number; passes: number; off?: boolean }, passes = false) =>
  o.off ? 'none' : `${o.power} · ${o.speed}${passes ? ` · ${o.passes}×` : ''}`

function Start({ cfg, busy, onCfg, onNotify }: Shared) {
  const [err, setErr] = useState('')
  const use = async (name: string) => {
    setErr('')
    try { onCfg(await api.setActivePreset(name)); onNotify(`${name} loaded`) } catch (x) { setErr((x as Error).message) }
  }
  return (
    <>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead><tr><th>Material</th><th>Cut: power · speed · passes</th><th>Engrave lines</th><th>Engrave image</th><th>Note</th><th /></tr></thead>
          <tbody>
            {cfg.config.presets.map((m) => (
              <tr key={m.name}>
                <td>{m.name}{m.starting ? '' : <span className="muted small"> · yours</span>}</td>
                <td className="m">{opText(m.cut, true)}</td>
                <td className="m">{opText(m.score)}</td>
                <td className="m">{opText(m.engrave)}</td>
                <td className="mut">{m.note}</td>
                <td>{m.name === cfg.config.activePreset ? <span className="ok small">Active</span> : <Button size="sm" disabled={busy} onClick={() => use(m.name)}>Use</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {err && <p className="error small" style={{ margin: '10px 20px 0' }}>{err}</p>}
      <p className="guide-foot">Typical starting values for 20 W diode lasers with air assist, about. Wood varies a lot between sheets: run the test grid before a big job.</p>
      <div className="warnbox"><b>Never put these under the laser:</b> {NEVER}</div>
    </>
  )
}

type GridMode = TestGrid['mode'] | 'custom'

const niceStep = (v: number, share: number) => Math.max(10, Math.round((v * share) / 10) * 10)
const clampInt = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)))

/** A custom test around the material's own values: one setting across and another down, the base block in the middle. */
function defaultCustom(cfg: ConfigResponse, mode: 'engrave' | 'cut'): CustomSpec {
  const op = mode === 'cut' ? cfg.preset.cut : cfg.preset.score
  const power = Math.min(100, Math.max(1, op.power)), speed = Math.min(18000, Math.max(30, op.speed)), passes = Math.min(20, Math.max(1, op.passes))
  if (mode === 'cut') {
    return { mode, power, speed, passes, cols: { param: 'speed', step: niceStep(speed, 0.25), below: 2, above: 2 }, rows: { param: 'passes', step: 1, below: Math.min(1, passes - 1), above: 1 } }
  }
  const pstep = Math.max(1, Math.min(10, Math.floor((power - 1) / 2), Math.floor((100 - power) / 2)))
  return { mode, power, speed, passes, cols: { param: 'power', step: pstep, below: 2, above: 2 }, rows: { param: 'speed', step: niceStep(speed, 0.25), below: 1, above: 1 } }
}

/** What a square's value of the setting that changes is called in the grid headers. */
const axisText = (axis: GridSection['colAxis'], c: { power: number; speed: number; passes: number }) =>
  axis === 'passes' ? `${c.passes}×` : axis === 'speed' ? fmtSpeed(c.speed) : String(Math.round(c.power * 10) / 10)

const AXIS_NAME = { power: 'Power %', speed: 'speed mm/s', passes: 'passes', '': '' } as const

/** One axis of a custom test: which setting changes, by how much, and how many squares go below and above the base block. */
function AxisRow({ label, axis, unit, onChange }: { label: string; axis: AxisSpec; unit: SpeedUnit; onChange: (a: AxisSpec) => void }) {
  const speed = axis.param === 'speed'
  const stepUnit = axis.param === 'power' ? '%' : speed ? unit : '×'
  return (
    <div className="caxis">
      <b>{label}</b>
      <Select aria-label={`${label}: setting that changes`} value={axis.param} onChange={(e) => onChange({ ...axis, param: e.target.value as AxisSpec['param'], step: e.target.value === 'passes' ? 1 : e.target.value === 'power' ? 10 : axis.step })}>
        <option value="">Nothing</option>
        <option value="power">Power</option>
        <option value="speed">Speed</option>
        <option value="passes">Passes</option>
      </Select>
      {axis.param && (
        <>
          <CommitField label="±" aria-label={`${label}: step`} unit={stepUnit} min={0} digits={axis.param === 'passes' ? 0 : speed ? 2 : 1}
            value={speed ? speedToUnit(axis.step, unit) : axis.step} onCommit={(v) => onChange({ ...axis, step: speed ? speedFromUnit(v, unit) : axis.param === 'passes' ? Math.max(1, Math.round(v)) : v })} />
          <CommitField label="−" aria-label={`${label}: squares below the base block`} digits={0} min={0} max={8} value={axis.below} onCommit={(v) => onChange({ ...axis, below: clampInt(v, 0, 8) })} />
          <CommitField label="+" aria-label={`${label}: squares above the base block`} digits={0} min={0} max={8} value={axis.above} onCommit={(v) => onChange({ ...axis, above: clampInt(v, 0, 8) })} />
        </>
      )}
    </div>
  )
}

/**
 * The test grid tab explains the test and starts it. Round 1 is a small board around the material's values, or a
 * custom one: a base block (say 50 % and 2 passes at a sensible speed) with settings that step up and down beside it.
 * Picking the best square and refining happen on the bed, in the inspector of the workspace.
 */
function Grid({ cfg, job, onJob, onNotify, onClose }: Shared) {
  const unit = prefsOf(cfg.config).speedUnit
  const [mode, setMode] = useState<GridMode>('engrave')
  const [custom, setCustom] = useState<CustomSpec>(() => defaultCustom(cfg, 'cut'))
  // How the titles and numbers are burned: lightly, whatever the squares use. Continues what the boards on the bed use.
  const [label, setLabel] = useState({ power: job?.grid?.labelPower || 40, speed: job?.grid?.labelSpeed || 3000 })
  const [spec, setSpec] = useState<TestGrid | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const customKey = JSON.stringify(custom)
  useEffect(() => {
    let live = true
    const req = mode === 'custom' ? api.customTestGrid(JSON.parse(customKey)) : api.testGridSpec(mode)
    req.then((s) => { if (live) { setSpec(s); setErr('') } }).catch((x) => { if (live) { setSpec(null); setErr(x.message) } })
    return () => { live = false }
  }, [mode, customKey])

  // The first board goes in the front left corner, where a scrap is easy to reach. With boards already on the bed it
  // goes after them instead, so nothing is burned over.
  const after = job?.source === 'testgrid'
  const burn = async () => {
    setErr(''); setBusy(true)
    try {
      onJob(await api.testGrid(mode === 'custom' ? custom.mode : mode, { x: 10, y: 10 }, after, mode === 'custom' ? custom : undefined, label))
      onNotify('Test grid placed. Frame it, then hold Start.')
      onClose()
    } catch (x) { setErr((x as Error).message); setBusy(false) }
  }
  const edit = (p: Partial<CustomSpec>) => setCustom((c) => ({ ...c, ...p }))

  const size = spec ? `${Math.round(spec.width)} × ${Math.round(spec.height)} mm` : 'a small board'
  const S: [string, string][] = [
    ['Burn the first round', `${size} ${mode === 'custom' ? 'around the block you set' : `around your ${cfg.preset.name} values`}. Put a scrap in the front left corner, focused as usual`],
    ['Frame it, then Start', 'The board is loaded as a normal job'],
    ['Click the best square on the bed', 'The darkest even one for engraving, the first clean cut-out for cutting'],
    ['Refine or save', 'Refine burns a finer board next to this one, centred on your square. Save puts its values in your material'],
  ]

  const rowsOf = (s: GridSection) => Array.from({ length: s.rows }, (_, i) => s.rows - 1 - i) // front row at the bottom, as on the bed
  const sec0 = spec?.sections[0]
  const hint = mode !== 'custom'
    ? `${mode === 'cut' ? 'Passes across, ' : 'Power % across, '}speed mm/s down (slowest at the top). This is round 1; later rounds zoom in on the square you pick.`
    : sec0 ? [sec0.colAxis && `${AXIS_NAME[sec0.colAxis]} across`, sec0.rowAxis && `${AXIS_NAME[sec0.rowAxis]} up the rows`].filter(Boolean).join(', ') + '. Everything else stays at the base block.' : ''

  return (
    <div className="tg">
      <div className="tsteps">
        <ol>{S.map((x, i) => <li key={i} className={i === 0 ? 'on' : ''}><i>{i + 1}</i><span><b>{x[0]}</b>{x[1]}</span></li>)}</ol>
      </div>
      <div className="gridw">
        <div className="top">
          <div style={{ width: 380 }}>
            <Segmented aria-label="Grid type" value={mode} onChange={(m) => { setMode(m); setSpec(null) }} options={[{ value: 'engrave', label: 'Engrave grid' }, { value: 'cut', label: 'Cut grid' }, { value: 'both', label: 'Both' }, { value: 'custom', label: 'Custom' }]} />
          </div>
          <span className="grow" />
          <Button disabled={!spec || busy} onClick={burn}>{after ? 'Burn a new test grid' : 'Burn test grid'}</Button>
        </div>
        <div className="crow">
          <b>Labels</b>
          <CommitField label="P" aria-label="Label power" unit="%" min={1} max={100} digits={1} value={label.power} onCommit={(v) => setLabel((l) => ({ ...l, power: Math.min(100, Math.max(1, v)) }))} />
          <CommitField label="S" aria-label="Label speed" unit={unit} {...speedInput(unit)} digits={2} value={speedToUnit(label.speed, unit)} onCommit={(v) => setLabel((l) => ({ ...l, speed: Math.min(18000, Math.max(30, speedFromUnit(v, unit))) }))} />
          <span className="muted small">The titles and numbers. Raise the power or slow down if they come out too faint.</span>
        </div>
        {mode === 'custom' && (
          <div className="cform">
            <div className="crow">
              <b>Test</b>
              <Segmented aria-label="Custom test type" value={custom.mode} onChange={(m) => setCustom(defaultCustom(cfg, m))} options={[{ value: 'cut', label: 'Cut' }, { value: 'engrave', label: 'Engrave' }]} />
              <span className="muted small">Starts from the material's {custom.mode === 'cut' ? 'cut' : 'engrave lines'} values.</span>
            </div>
            <div className="crow">
              <b>Base block</b>
              <CommitField label="P" aria-label="Base power" unit="%" min={1} max={100} digits={1} value={custom.power} onCommit={(v) => edit({ power: v })} />
              <CommitField label="S" aria-label="Base speed" unit={unit} {...speedInput(unit)} digits={2} value={speedToUnit(custom.speed, unit)} onCommit={(v) => edit({ speed: speedFromUnit(v, unit) })} />
              <CommitField label="×" aria-label="Base passes" min={1} max={20} digits={0} value={custom.passes} onCommit={(v) => edit({ passes: clampInt(v, 1, 20) })} />
            </div>
            <AxisRow label="Across" axis={custom.cols} unit={unit} onChange={(cols) => edit({ cols })} />
            <AxisRow label="Down" axis={custom.rows} unit={unit} onChange={(rows) => edit({ rows })} />
            <p className="muted small" style={{ margin: 0 }}>Each setting that changes steps up and down from the base block in the middle: − is how many squares go below it, + how many above. Everything else stays at the base block.</p>
          </div>
        )}
        <div className="muted small">{hint}</div>
        <div className="tgsecs">
        {spec?.sections.map((sec) => (
          <div key={sec.mode} className="tgsec">
            <div className="small"><b>{sec.mode === 'engrave' ? 'Engrave' : 'Cut'} test grid</b></div>
            <div className="tgrid" style={{ gridTemplateColumns: `28px repeat(${sec.cols}, minmax(0, 28px))` }}>
              <span />
              {sec.cells.slice(0, sec.cols).map((c, i) => <span key={i} className="h">{sec.colAxis ? axisText(sec.colAxis, c) : ''}</span>)}
              {rowsOf(sec).map((r) => [
                <span key={`h${r}`} className="h r">{sec.rowAxis ? axisText(sec.rowAxis, sec.cells[r * sec.cols]) : ''}</span>,
                ...Array.from({ length: sec.cols }, (_, c) => {
                  const cell = sec.cells[r * sec.cols + c]
                  const e = energy(cell.power, cell.speed, cell.passes)
                  const base = sec.custom && cell.power === sec.custom.power && cell.speed === sec.custom.speed && cell.passes === sec.custom.passes
                  return <span key={c} className={`cell ${sec.mode === 'cut' && e >= 5 ? 'hole' : ''} ${base ? 'base' : ''}`} title={`${cell.power} % · ${fmtSpeed(cell.speed)} mm/s · ${cell.passes}×`} style={{ background: woodBurn(e) }} />
                }),
              ])}
            </div>
          </div>
        ))}
        </div>
        <p className="muted small" style={{ margin: 0 }}>Square colours are a rough preview for plywood. Compare with the real burn.{mode === 'custom' ? ' The outlined square is the base block.' : ''}</p>
        {err && <p className="error small">{err}</p>}
      </div>
    </div>
  )
}

function Fix() {
  return (
    <div className="tbl-wrap" style={{ paddingBottom: 16 }}>
      <table className="tbl">
        <thead><tr><th>What you see</th><th>Likely cause</th><th>Try</th></tr></thead>
        <tbody>{FIX.map((f) => <tr key={f[0]}><td>{f[0]}</td><td className="mut">{f[1]}</td><td>{f[2]}</td></tr>)}</tbody>
      </table>
    </div>
  )
}
