import { useEffect, useState } from 'react'
import { api, type ConfigResponse, type GridSection, type Job, type MachineState, type TestGrid } from '../../lib/api'
import { Button, Segmented, Sheet } from '../../components'
import { fmtSpeed } from '../../lib/format'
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

type Pick = { round: number; section: number; square: number }

function Grid({ cfg, job, onCfg, onJob, onNotify, onClose }: Shared) {
  const [mode, setMode] = useState<TestGrid['mode']>('engrave')
  const [spec, setSpec] = useState<TestGrid | null>(null)
  const [fresh, setFresh] = useState(false) // start a new session instead of continuing the placed one
  const [pick, setPick] = useState<Pick | null>(null)
  const [saved, setSaved] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const placed = job?.source === 'testgrid' && job.grid && !fresh ? job.grid : null
  useEffect(() => {
    if (placed) return
    let live = true
    api.testGridSpec(mode).then((s) => live && setSpec(s)).catch((x) => live && setErr(x.message))
    return () => { live = false }
  }, [mode, placed])
  const shown = placed ?? spec
  const picked = shown && pick && pick.round === shown.round && shown.sections[pick.section]?.cells[pick.square] ? pick : null

  const run = async (f: () => Promise<Job>, note: string) => {
    setErr(''); setBusy(true)
    try {
      onJob(await f())
      onNotify(note)
      onClose()
      return true
    } catch (x) { setErr((x as Error).message); setBusy(false); return false }
  }
  // The first board goes in the front left corner, where a scrap is easy to reach; the next rounds follow to its right.
  const burn = () => spec && run(() => api.testGrid(mode, { x: 10, y: 10 }), 'Test grid placed. Frame it, then hold Start.').then((ok) => { if (ok) { setPick(null); setFresh(false) } })
  const refine = () => picked && run(() => api.refineTestGrid(picked.section, picked.square), `Round ${(shown?.round ?? 1) + 1} placed next to the last one. Frame it, then hold Start.`)
  const sel = picked && shown ? shown.sections[picked.section] : null
  const cell = picked && sel ? sel.cells[picked.square] : null
  const save = async () => {
    if (!sel || !cell) return
    setErr('')
    try {
      await api.savePreset({ ...cfg.preset, [sel.mode === 'engrave' ? 'score' : 'cut']: { power: cell.power, speed: cell.speed, passes: cell.passes } })
      onCfg(await api.config())
      setSaved(true)
      onNotify(`Saved to ${cfg.preset.name}`)
    } catch (x) { setErr((x as Error).message) }
  }

  const pickMode = sel ? sel.mode : mode === 'cut' ? 'cut' : 'engrave'
  const round = shown?.round ?? 1
  const stp = saved ? 5 : picked ? 4 : placed ? 3 : 1
  const S5: [string, string][] = [
    ['Burn the first round', `A small board (${shown ? `${Math.round(shown.width)} × ${Math.round(shown.height)} mm` : 'about 52 × 53 mm'}) around your ${cfg.preset.name} values. Put a scrap in the front left corner, focused as usual`],
    ['Frame it, then Start', 'The board is loaded as a normal job'],
    ['Tap the square you like', pickMode === 'cut' ? 'The first clean cut-out' : 'The darkest even one'],
    ['Refine or save', 'Refine burns a finer board next to this one, centred on your square. Save puts it in your material'],
  ]
  const cur = (i: number) => (i + 1 < stp ? 'ok' : i + 1 === stp ? 'on' : '')

  const rowsOf = (s: GridSection) => Array.from({ length: s.rows }, (_, i) => s.rows - 1 - i) // front row at the bottom, as on the bed

  return (
    <div className="tg">
      <div className="tsteps">
        <ol>{S5.map((x, i) => <li key={i} className={cur(i)}><i>{i + 1 < stp ? '✓' : i + 1}</i><span><b>{x[0]}</b>{x[1]}</span></li>)}</ol>
      </div>
      <div className="gridw">
        <div className="top">
          <div style={{ width: 300 }}>
            <Segmented aria-label="Grid type" value={placed ? placed.mode : mode} onChange={(m) => { setMode(m); setFresh(true); setSpec(null); setPick(null); setSaved(false) }} options={[{ value: 'engrave', label: 'Engrave grid' }, { value: 'cut', label: 'Cut grid' }, { value: 'both', label: 'Both' }]} />
          </div>
          <span className="grow" />
          {placed
            ? <Button disabled={busy} onClick={() => { setFresh(true); setPick(null); setSaved(false) }}>Start over</Button>
            : <Button disabled={!spec || busy} onClick={burn}>Burn test grid</Button>}
        </div>
        <div className="muted small">
          {placed ? <b>Round {round}. </b> : null}
          {sel?.colAxis === 'passes' || (!sel && mode === 'cut') ? 'Passes across, ' : 'Power % across, '}speed mm/s down (slowest at the top). Pick the square you like.
        </div>
        <div className="tgsecs">
        {shown?.sections.map((sec, si) => (
          <div key={sec.mode} className="tgsec">
            <div className="small"><b>{sec.mode === 'engrave' ? 'Engrave' : 'Cut'} test grid</b></div>
            <div className="tgrid" style={{ gridTemplateColumns: `28px repeat(${sec.cols}, minmax(0, 28px))` }}>
              <span />
              {sec.cells.slice(0, sec.cols).map((c, i) => <span key={i} className="h">{sec.colAxis === 'passes' ? `${c.passes}×` : c.power}</span>)}
              {rowsOf(sec).map((r) => [
                <span key={`h${r}`} className="h r">{fmtSpeed(sec.cells[r * sec.cols].speed)}</span>,
                ...Array.from({ length: sec.cols }, (_, c) => {
                  const i = r * sec.cols + c, cell = sec.cells[i]
                  const e = energy(cell.power, cell.speed, cell.passes)
                  const on = picked?.section === si && picked.square === i
                  const label = `${sec.colAxis === 'passes' ? `${cell.passes} passes at ` : `${cell.power} % at `}${fmtSpeed(cell.speed)} mm/s`
                  return (
                    <button key={i} className={`cell ${sec.mode === 'cut' && e >= 5 ? 'hole' : ''} ${on ? 'sel' : ''}`} style={{ background: woodBurn(e) }}
                      title={`${sec.mode} ${label}`} aria-label={`${sec.mode} ${label}`} aria-pressed={on}
                      onClick={() => { setPick({ round, section: si, square: i }); setSaved(false) }} />
                  )
                }),
              ])}
            </div>
          </div>
        ))}
        </div>
        <p className="muted small" style={{ margin: 0 }}>Square colours are a rough preview for plywood. Compare with the real burn.</p>
        {cell && (
          <div className="pick">
            <span>Picked <b className="mono">{cell.power} % · {cell.speed} mm/min · {cell.passes}×</b></span>
            <span className="grow" />
            <Button disabled={busy || !placed} onClick={refine} title={placed ? undefined : 'Burn this round first'}>Refine around it</Button>
            <Button variant="fire" disabled={saved} onClick={save}>{saved ? 'Saved' : `Save as ${pickMode === 'cut' ? 'Cut' : 'Engrave lines'}`}</Button>
          </div>
        )}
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
