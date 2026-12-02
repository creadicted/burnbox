import type { Job, Point } from '../../lib/api'
import { Button, IconCrosshair, IconTarget } from '../../components'
import { CommitField } from './CommitField'

type Props = {
  job: Job; bedW: number; bedH: number; head: Point; unit: 'mm' | 'in'
  disabled: boolean; canResize: boolean
  onMove: (p: Point) => void
  onWidth: (mm: number) => void
}

/** X, Y, W, H of the job on the bed, centring, and "move to laser". */
export function JobPositionTab({ job, bedW, bedH, head, unit, disabled, canResize, onMove, onWidth }: Props) {
  const b = job.analysis.bounds
  const f = unit === 'in' ? 25.4 : 1
  const x = b.minX + job.offset.x, y = b.minY + job.offset.y
  const w = b.maxX - b.minX, h = b.maxY - b.minY
  const e = job.analysis.extent
  const clamp = (p: Point): Point => e.empty ? p : { x: Math.min(Math.max(p.x, -e.minX), bedW - e.maxX), y: Math.min(Math.max(p.y, -e.minY), bedH - e.maxY) }
  const place = (nx: number, ny: number) => onMove(clamp({ x: nx - b.minX, y: ny - b.minY }))
  return (
    <div className="tab-body">
      <div className="geo">
        <CommitField label="X" unit={unit} disabled={disabled} value={x / f} digits={unit === 'in' ? 2 : 1} onCommit={(v) => place(v * f, y)} />
        <CommitField label="Y" unit={unit} disabled={disabled} value={y / f} digits={unit === 'in' ? 2 : 1} onCommit={(v) => place(x, v * f)} />
        <CommitField label="W" unit={unit} disabled={disabled || !canResize} value={w / f} digits={unit === 'in' ? 2 : 1} min={1}
          title={canResize ? 'Width: the job scales proportionally' : 'This file cannot be scaled'} onCommit={(v) => v > 0 && onWidth(v * f)} />
        <CommitField label="H" unit={unit} disabled value={h / f} digits={unit === 'in' ? 2 : 1} title="Height follows the width" onCommit={() => {}} />
      </div>
      <div className="geo">
        <Button icon={<IconCrosshair size={16} />} disabled={disabled} onClick={() => place((bedW - w) / 2, (bedH - h) / 2)}>Center on bed</Button>
        <Button icon={<IconTarget size={16} />} disabled={disabled} title="Put the job's lower-left corner where the laser head is" onClick={() => place(head.x, head.y)}>Move to laser</Button>
      </div>
      {!canResize && <p className="hint small">G-code files and test grids keep their size.</p>}
    </div>
  )
}
