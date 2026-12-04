import type { GridSquare } from '../../lib/inspect'
import type { SpeedUnit, TestGrid } from '../../lib/api'
import { speedToUnit } from '../../lib/prefs'
import { Button } from '../../components'

type Props = {
  grid: TestGrid
  /** The square picked on the bed, if any. */
  square: GridSquare | null
  unit: SpeedUnit
  material: string
  /** The laser is running a program, or the board is not placed. */
  busy: boolean
  onRefine: () => void
  onSave: () => void
  onStartOver: () => void
}

/**
 * Inspector panel of a test grid: which round it is, the square picked on the bed with its settings, and what to do
 * with it. Refine burns a finer board beside this one, centred on the square; Save puts its values in the material.
 */
export function GridPanel({ grid, square, unit, material, busy, onRefine, onSave, onStartOver }: Props) {
  const c = square?.cell
  const what = square?.mode === 'cut' ? 'Cut' : 'Engrave lines'
  return (
    <div className="gridpanel">
      <div className="t">Test grid, round {grid.round}</div>
      {square && c ? (
        <>
          <div className="vals mono" aria-label="Picked square">
            {square.mode === 'cut' ? 'Cut' : 'Engrave'} · {c.power} % · {speedToUnit(c.speed, unit)} {unit} · {c.passes}×
          </div>
          <div className="acts">
            <Button size="sm" variant="primary" disabled={busy} onClick={onRefine}>Refine around it</Button>
            <Button size="sm" disabled={busy} onClick={onSave} title={`Replaces ${what} in ${material}`}>Save as {what}</Button>
          </div>
          <p className="note">Refine places a finer board beside this one. Save writes these values into {material}.</p>
        </>
      ) : (
        <p className="note">Burn it, then click the best square on the bed: the darkest even one for engraving, the first clean cut-out for cutting.</p>
      )}
      <Button size="sm" variant="ghost" disabled={busy} onClick={onStartOver} title="A new round 1, placed after the boards on the bed">Start over</Button>
    </div>
  )
}
