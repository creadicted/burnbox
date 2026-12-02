import { useRef } from 'react'
import type { Job } from '../../lib/api'
import { fmtTime } from '../../lib/format'
import { fmtLen } from '../../lib/prefs'
import { Button, Card, Dropzone } from '../../components'

export function JobCard({ unit, job, onFile, onClear, disabled }: { unit: 'mm' | 'in'; job: Job | null; onFile: (f: File) => void; onClear: () => void; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const b = job?.analysis.bounds
  return (
    <Card className="job">
      <input ref={input} type="file" hidden accept=".svg,.png,.jpg,.jpeg,.webp,.bmp,.gcode,.nc,.gc,.ngc"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = '' }} />
      {job && b ? (
        <>
          <div className="row">
            <b className="grow ellipsis">{job.name}</b>
            <Button variant="ghost" size="sm" disabled={disabled} onClick={onClear}>Remove</Button>
          </div>
          <div className="muted small">
            {fmtLen(b.maxX - b.minX, unit)} × {fmtLen(b.maxY - b.minY, unit)} · about {fmtTime(job.analysis.estSeconds)}
          </div>
          <div className="legend small">
            {job.design?.layers.map((l) => <span key={l.op} className={l.op}>{l.op === 'cut' ? 'Cut' : 'Engrave lines'}</span>)}
            {job.design?.raster && <span className="raster">Engrave image</span>}
            {job.source === 'gcode' && <span className="gcode">G-code, its own settings</span>}
          </div>
          <Button variant="ghost" size="sm" disabled={disabled} onClick={() => input.current?.click()}>Open another file</Button>
        </>
      ) : (
        <Dropzone onClick={() => input.current?.click()} title="Open a file"
          description="SVG to cut or engrave, PNG/JPG to engrave, or G-code. You can also drop it on the bed." />
      )}
    </Card>
  )
}
