import type { ReactNode } from 'react'
import type { ConfigResponse, Job, MachineState, Op, Point } from '../../lib/api'
import { fmtTime } from '../../lib/format'
import { prefsOf } from '../../lib/prefs'
import { Dropzone, IconAdjustmentsHorizontal, IconArrowsMove, IconPencil, IconPhoto, IconScissors, IconTarget, IconTrash, Segmented } from '../../components'
import { JobPositionTab } from './JobPositionTab'
import { LaserTab } from './LaserTab'
import { OperationRow } from './OperationRow'
import type { Laser } from './useLaser'

export type Tab = 'job' | 'laser'

type Props = {
  cfg: ConfigResponse; machine: MachineState; job: Job | null; preview: string | null
  tab: Tab; onTab: (t: Tab) => void
  running: boolean; canResize: boolean
  laser: Laser; act: (f: () => Promise<unknown>) => void
  onOpen: () => void; onClear: () => void
  onMove: (p: Point) => void; onWidth: (mm: number) => void
  onOps: (o: { cut?: Op; score?: Op; engrave?: Op }) => void
  onGuide: () => void
  /** Replaces the operation row of a test grid job. */
  gridPanel?: ReactNode
  children: ReactNode
}

function Thumb({ job, preview, color }: { job: Job; preview: string | null; color: string }) {
  const b = job.analysis.bounds
  const paths = job.design ? job.design.layers.flatMap((l) => l.paths.map((p) => ({ op: l.op, p }))) : (job.analysis.cuts ?? []).map((p) => ({ op: 'cut', p }))
  const w = Math.max(b.maxX - b.minX, 0.001), h = Math.max(b.maxY - b.minY, 0.001)
  return (
    <span className="thumb" style={{ background: color }}>
      {preview ? <img src={preview} alt="" /> : (
        <svg viewBox={`${b.minX} ${-b.maxY} ${w} ${h}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          {paths.slice(0, 200).map((x, i) => (
            <path key={i} d={x.p.map((q, j) => `${j ? 'L' : 'M'}${q.x},${-q.y}`).join('')} fill="none" strokeWidth={1.6} vectorEffect="non-scaling-stroke"
              stroke={x.op === 'cut' ? 'var(--laser)' : 'var(--engrave)'} />
          ))}
        </svg>
      )}
    </span>
  )
}

export function Inspector(p: Props) {
  const { cfg, job, machine } = p
  const prefs = prefsOf(cfg.config)
  const b = job?.analysis.bounds
  const unit = prefs.lengthUnit
  const f = unit === 'in' ? 25.4 : 1
  const fmt = (mm: number) => `${(mm / f).toFixed(unit === 'in' ? 2 : 1)}`
  const cutN = job?.design?.layers.find((l) => l.op === 'cut')?.paths.length ?? 0
  const engN = job?.design?.layers.find((l) => l.op === 'engrave')?.paths.length ?? 0
  const raster = job?.design?.raster
  const shapes = job?.design ? cutN + engN + (raster ? 1 : 0) : job?.grid ? job.grid.sections.reduce((n, s) => n + s.cells.length, 0) : (job?.analysis.cuts?.length ?? 0)
  const plywood = cfg.preset.name.toLowerCase().startsWith('plywood')
  const noun = job?.grid ? 'square' : 'shape'
  const shape = (n: number) => `${n} ${noun}${n === 1 ? '' : 's'}`
  const head = p.laser.pos
  const tab: Tab = job ? p.tab : 'laser'
  const ops = job?.ops
  const row = (key: 'cut' | 'score' | 'engrave', name: string, tone: 'laser' | 'engrave' | 'image', icon: ReactNode, detail: string) => (
    <OperationRow key={key} name={name} tone={tone} icon={icon} detail={detail} op={ops![key]} unit={prefs.speedUnit}
      disabled={p.running} showVerdict={plywood && key !== 'engrave'} onChange={(o) => p.onOps({ [key]: o })} onHelp={p.onGuide} />
  )
  return (
    <aside className="insp">
      <div className="scrl">
        <section className="sec">
          {job && b ? (
            <div className="file">
              <Thumb job={job} preview={p.preview} color={cfg.preset.color || 'var(--plywood)'} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="n ellipsis" title={job.name}>{job.name}</div>
                <div className="s">{fmt(b.maxX - b.minX)} × {fmt(b.maxY - b.minY)} {unit}, {shape(shapes)}</div>
              </div>
              <button type="button" className="icon" aria-label="Remove file" title="Remove file" disabled={p.running} onClick={p.onClear}><IconTrash size={18} /></button>
            </div>
          ) : (
            <Dropzone onClick={p.onOpen} title="Open a file" description="SVG to cut or engrave, PNG/JPG to engrave, or G-code. You can also drop it on the bed." />
          )}
        </section>

        <section className="sec">
          <Segmented aria-label="Inspector" value={tab} onChange={p.onTab}
            options={[{ value: 'job', label: <><IconArrowsMove size={14} />Job position</>, title: 'Job position' }, { value: 'laser', label: <><IconTarget size={14} />Laser</>, title: 'Laser' }]} />
          <div style={{ height: 12 }} />
          {tab === 'job' && job && b ? (
            <JobPositionTab job={job} bedW={cfg.bedWidth} bedH={cfg.bedHeight} head={head} unit={unit} disabled={p.running} canResize={p.canResize}
              onMove={p.onMove} onWidth={p.onWidth} />
          ) : (
            <LaserTab cfg={cfg} m={machine} laser={p.laser} act={p.act} />
          )}
          {!job && <p className="hint small" style={{ marginTop: 8 }}>Open a file to place it on the bed.</p>}
        </section>

        {job && (
          <section className="sec">
            <h4><IconAdjustmentsHorizontal size={14} />What happens</h4>
            {job.problem && <p className="warn small">{job.problem}</p>}
            {ops && job.design ? (
              <>
                {cutN > 0 && row('cut', 'Cut', 'laser', <IconScissors size={16} />, shape(cutN))}
                {engN > 0 && row('score', 'Engrave lines', 'engrave', <IconPencil size={16} />, shape(engN))}
                {raster && row('engrave', 'Engrave image', 'image', <IconPhoto size={16} />, '')}
                <p className="note">Engrave runs first, then cuts from the inside out. Changes here are for this job only.</p>
              </>
            ) : job.source === 'testgrid' && p.gridPanel ? (
              p.gridPanel
            ) : (
              <div className="op"><div className="op-head"><span className="opi image"><IconPencil size={16} /></span>
                <div className="op-text"><div className="t">{job.source === 'testgrid' ? 'Test grid' : 'G-code'}</div>
                  <div className="d">{job.source === 'testgrid' ? 'values are set per square' : 'its own settings'}</div></div></div></div>
            )}
          </section>
        )}

        {job && (
          <section className="sec est">
            <span className="muted">Estimated time</span>
            <b className="mono">{job.problem ? '–' : fmtTime(job.analysis.estSeconds)}</b>
          </section>
        )}
      </div>
      {p.children}
    </aside>
  )
}
