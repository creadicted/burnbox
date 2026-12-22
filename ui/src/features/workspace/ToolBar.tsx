import type { ReactNode } from 'react'
import { cx, IconArrowBackUp, IconCamera, IconFolderOpen, IconGrid4x4, IconHandStop, IconInfoCircle, IconLine, IconOval, IconRectangle, IconPointer, IconRuler2, IconSquareDashed, IconTarget, IconUpload, IconWood } from '../../components'

export type Tool = 'select' | 'pan' | 'measure' | 'zone' | 'move' | 'inspect' | 'rect' | 'ellipse' | 'line'

type Props = {
  tool: Tool; onTool: (t: Tool) => void
  camera: boolean; cameraAvailable: boolean; onCamera: () => void
  material: boolean; onMaterial: () => void
  grid: boolean; onGrid: () => void
  onOpen: () => void
  onDrawings: () => void
  /** Drawing is off while the bed is checked or burning. */
  drawLocked: boolean
  canUndo: boolean; onUndo: () => void
}

type Item = { id: string; tip: string; key: string; icon: ReactNode; on?: boolean; disabled?: boolean; run: () => void }

/** Floating vertical tool bar with single-key shortcuts (handled in Workspace). */
export function ToolBar(p: Props) {
  const groups: Item[][] = [
    [
      { id: 'select', tip: 'Select', key: 'V', icon: <IconPointer size={20} />, on: p.tool === 'select', run: () => p.onTool('select') },
      { id: 'pan', tip: 'Pan', key: 'H', icon: <IconHandStop size={20} />, on: p.tool === 'pan', run: () => p.onTool('pan') },
      { id: 'measure', tip: 'Measure', key: 'M', icon: <IconRuler2 size={20} />, on: p.tool === 'measure', run: () => p.onTool('measure') },
      { id: 'inspect', tip: 'Inspect an object', key: 'I', icon: <IconInfoCircle size={20} />, on: p.tool === 'inspect', run: () => p.onTool('inspect') },
      { id: 'zone', tip: 'Frame an area', key: 'Z', icon: <IconSquareDashed size={20} />, on: p.tool === 'zone', run: () => p.onTool('zone') },
    ],
    [
      { id: 'rect', tip: 'Draw a rectangle', key: 'R', icon: <IconRectangle size={20} />, on: p.tool === 'rect', disabled: p.drawLocked, run: () => p.onTool('rect') },
      { id: 'ellipse', tip: 'Draw an ellipse', key: 'E', icon: <IconOval size={20} />, on: p.tool === 'ellipse', disabled: p.drawLocked, run: () => p.onTool('ellipse') },
      { id: 'line', tip: 'Draw a line', key: 'L', icon: <IconLine size={20} />, on: p.tool === 'line', disabled: p.drawLocked, run: () => p.onTool('line') },
    ],
    [
      { id: 'laser', tip: 'Move laser: click the bed to send the head there', key: 'J', icon: <IconTarget size={20} />, on: p.tool === 'move', run: () => p.onTool('move') },
      { id: 'camera', tip: p.cameraAvailable ? 'Camera overlay' : 'Camera overlay (set up a camera first)', key: 'C', icon: <IconCamera size={20} />, on: p.camera, disabled: !p.cameraAvailable, run: p.onCamera },
      { id: 'material', tip: 'Material preview', key: 'W', icon: <IconWood size={20} />, on: p.material, run: p.onMaterial },
      { id: 'grid', tip: 'Grid and snap', key: 'G', icon: <IconGrid4x4 size={20} />, on: p.grid, run: p.onGrid },
    ],
    [
      { id: 'open', tip: 'Open file', key: 'O', icon: <IconUpload size={20} />, run: p.onOpen },
      { id: 'drawings', tip: 'Drawings saved on the Pi', key: 'D', icon: <IconFolderOpen size={20} />, run: p.onDrawings },
      { id: 'undo', tip: 'Undo', key: 'Ctrl+Z', icon: <IconArrowBackUp size={20} />, disabled: !p.canUndo, run: p.onUndo },
    ],
  ]
  return (
    <nav className="tools" aria-label="Tools">
      {groups.map((g, i) => (
        <div key={i} className="tools-group">
          {g.map((t) => (
            <button key={t.id} type="button" className={cx('tool', t.on && 'on')} aria-label={t.tip} aria-pressed={t.on ?? undefined}
              disabled={t.disabled} data-tip={`${t.tip} (${t.key})`} onClick={t.run}>
              {t.icon}
            </button>
          ))}
        </div>
      ))}
    </nav>
  )
}
