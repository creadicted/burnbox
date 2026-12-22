import type { DocOp } from '../../lib/doc'
import { Button, IconTrash, Segmented } from '../../components'

const OPS = [{ value: 'cut', label: 'Cut' }, { value: 'engrave', label: 'Engrave' }] as const

/** Floating options while drawing or with a shape selected: what the shape does, and delete. */
export function DrawBar({ op, onOp, canDelete, onDelete }: { op: DocOp; onOp: (o: DocOp) => void; canDelete: boolean; onDelete: () => void }) {
  return (
    <div className="drawbar" role="group" aria-label="Shape options" onPointerDown={(e) => e.stopPropagation()}>
      <Segmented aria-label="What the shape does" options={OPS} value={op} onChange={onOp} />
      {canDelete && <Button size="sm" variant="ghost" aria-label="Delete shape" title="Delete shape (Del)" icon={<IconTrash size={16} />} onClick={onDelete}>Delete</Button>}
    </div>
  )
}
