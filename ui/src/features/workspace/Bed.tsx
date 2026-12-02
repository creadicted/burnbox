import { useEffect, useRef, useState } from 'react'
import type { ConfigResponse, Job, MachineState, Point, Zone } from '../../lib/api'
import { machineToBed, prefsOf, snapDelta } from '../../lib/prefs'

export function Bed(props: {
  cfg: ConfigResponse; job: Job | null; preview: string | null; machine: MachineState; locked: boolean
  tool: 'zone' | null; zone: Zone | null; onZone: (z: Zone | null) => void
  onMove: (p: Point) => void; onFile: (f: File) => void
}) {
  const { cfg, job, preview, machine, locked, tool, zone, onZone, onMove, onFile } = props
  const W = cfg.bedWidth, H = cfg.bedHeight
  const prefs = prefsOf(cfg.config)
  const homeRight = !!cfg.config.origin?.endsWith('right')
  const homeBack = !!cfg.config.origin?.startsWith('back')
  const headPos = machineToBed({ x: machine.wpos[0], y: machine.wpos[1] }, cfg.config.origin, W, H)
  const svgRef = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<{ start: Point; from: Point } | null>(null)
  const [off, setOff] = useState<Point>(job?.offset ?? { x: 0, y: 0 })
  const [hover, setHover] = useState(false)
  const [zoneFrom, setZoneFrom] = useState<Point | null>(null)
  useEffect(() => { if (!drag) setOff(job?.offset ?? { x: 0, y: 0 }) }, [job, drag])

  const toBed = (e: React.PointerEvent | React.DragEvent): Point => {
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(svgRef.current!.getScreenCTM()!.inverse())
    return { x: pt.x, y: H - pt.y }
  }

  const inBed = (p: Point): Point => ({ x: Math.min(Math.max(p.x, 0), W), y: Math.min(Math.max(p.y, 0), H) })
  const b = job?.analysis.bounds
  const pad = 12
  const grid = []
  const gs = prefs.gridSpace
  // every fifth line is a major line
  for (let i = 0; i * gs <= W; i++) grid.push(<line key={'x' + i} x1={i * gs} y1={0} x2={i * gs} y2={H} className={i % 5 ? 'g1' : 'g5'} />)
  for (let i = 0; i * gs <= H; i++) grid.push(<line key={'y' + i} x1={0} y1={H - i * gs} x2={W} y2={H - i * gs} className={i % 5 ? 'g1' : 'g5'} />)

  // Keep everything the head travels to (overscan included) on the bed.
  const clamp = (p: Point): Point => {
    const e = job?.analysis.extent
    if (!e || e.empty) return p
    return {
      x: Math.min(Math.max(p.x, -e.minX), W - e.maxX),
      y: Math.min(Math.max(p.y, -e.minY), H - e.maxY),
    }
  }

  // Screen pixels to bed millimetres, for the pixel-based tolerances.
  const mmPerPx = () => (W + 2 * pad) / (svgRef.current?.getBoundingClientRect().width || W)
  const objTol = () => (prefs.snapObjects ? prefs.objectSnap * mmPerPx() : 0)
  const gridTol = prefs.snapGrid ? prefs.gridSnap : 0
  // Edges other things snap to: the bed, the zone and (for the zone) the job.
  const targets = (withJob: boolean) => {
    const xs = [0, W], ys = [0, H]
    if (zone) xs.push(zone.x, zone.x + zone.w), ys.push(zone.y, zone.y + zone.h)
    if (withJob && b && !b.empty) xs.push(b.minX + off.x, b.maxX + off.x), ys.push(b.minY + off.y, b.maxY + off.y)
    return { xs, ys }
  }
  const snapJob = (o: Point): Point => {
    if (!b || b.empty) return o
    const t = targets(false)
    const dx = snapDelta([b.minX + o.x, b.maxX + o.x], gs, gridTol, t.xs, objTol())
    const dy = snapDelta([b.minY + o.y, b.maxY + o.y], gs, gridTol, t.ys, objTol())
    return { x: o.x + dx, y: o.y + dy }
  }
  const snapPoint = (p: Point): Point => {
    const t = targets(true)
    return inBed({
      x: p.x + snapDelta([p.x], gs, gridTol, t.xs, objTol()),
      y: p.y + snapDelta([p.y], gs, gridTol, t.ys, objTol()),
    })
  }

  // Arrow keys nudge the job: Ctrl, plain and Shift use the step sizes from Settings.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (locked || tool || !b || b.empty || e.altKey || e.metaKey) return
      if (t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName))) return
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
      if (!dir) return
      e.preventDefault()
      const step = e.ctrlKey ? prefs.nudgeCtrl : e.shiftKey ? prefs.nudgeShift : prefs.nudgeArrow
      const next = clamp({ x: off.x + dir[0] * step, y: off.y + dir[1] * step })
      setOff(next)
      onMove(next)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const d = (pts: Point[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${(p.x + off.x).toFixed(2)},${(H - p.y - off.y).toFixed(2)}`).join('')

  return (
    <div className={`bed ${hover ? 'drop' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setHover(true) }}
      onDragLeave={() => setHover(false)}
      onDrop={(e) => { e.preventDefault(); setHover(false); const f = e.dataTransfer.files[0]; if (f) onFile(f) }}>
      <svg ref={svgRef} viewBox={`${-pad} ${-pad} ${W + 2 * pad} ${H + 2 * pad}`}
        className={`${tool === 'zone' ? 'zoning' : ''} contrast-${prefs.gridContrast}`}
        onPointerDown={(e) => {
          if (tool !== 'zone' || locked) return
          e.currentTarget.setPointerCapture(e.pointerId)
          setZoneFrom(snapPoint(toBed(e)))
          onZone(null)
        }}
        onPointerMove={(e) => {
          if (zoneFrom) {
            const p = snapPoint(toBed(e))
            onZone({ x: Math.min(zoneFrom.x, p.x), y: Math.min(zoneFrom.y, p.y), w: Math.abs(p.x - zoneFrom.x), h: Math.abs(p.y - zoneFrom.y) })
            return
          }
          if (!drag) return
          const p = toBed(e)
          setOff(clamp(snapJob({ x: drag.from.x + p.x - drag.start.x, y: drag.from.y + p.y - drag.start.y })))
        }}
        onPointerUp={() => {
          if (zoneFrom) { setZoneFrom(null); if (zone && (zone.w < 2 || zone.h < 2)) onZone(null); return }
          if (drag) { setDrag(null); onMove(off) }
        }}>
        <rect x={0} y={0} width={W} height={H} className="plate" />
        {grid}
        {/* The bed is always drawn with the front at the bottom; the home marker sits on the machine's origin corner. */}
        <circle cx={homeRight ? W : 0} cy={homeBack ? 0 : H} r={2.2} className="home" />
        <text x={homeRight ? W : 0} y={homeBack ? -4 : H + 9} className="lbl" textAnchor={homeRight ? 'end' : 'start'} dx={homeRight ? -4 : 4}>Home</text>
        <text x={homeRight ? 0 : W} y={H + 9} className="lbl" textAnchor={homeRight ? 'start' : 'end'}>{W} mm</text>
        <text x={W / 2} y={H + 9} className="lbl" textAnchor="middle">front</text>
        <text x={-3} y={0} className="lbl" textAnchor="end" dominantBaseline="hanging">{H}</text>

        {job && b && !b.empty && (
          <g className={`job ${locked || tool ? '' : 'movable'}`}
            onPointerDown={(e) => {
              if (locked || tool) return
              ;(e.target as Element).setPointerCapture?.(e.pointerId)
              setDrag({ start: toBed(e), from: off })
            }}>
            <rect className="hit" style={{ strokeWidth: prefs.clickTolerance * 2 }} x={b.minX + off.x} y={H - b.maxY - off.y} width={b.maxX - b.minX} height={b.maxY - b.minY} />
            <rect className="bbox" x={b.minX + off.x} y={H - b.maxY - off.y} width={b.maxX - b.minX} height={b.maxY - b.minY} />
            {job.design?.raster && (preview ? (
              <image href={preview} x={job.design.raster.x + off.x}
                y={H - off.y - job.design.raster.y - job.design.raster.height * job.design.raster.pixelSize}
                width={job.design.raster.width * job.design.raster.pixelSize}
                height={job.design.raster.height * job.design.raster.pixelSize}
                preserveAspectRatio="none" style={{ imageRendering: 'pixelated' }} />
            ) : (
              <rect className="raster-ph" x={b.minX + off.x} y={H - b.maxY - off.y} width={b.maxX - b.minX} height={b.maxY - b.minY} />
            ))}
            {job.design?.layers.map((l) => l.paths.map((pa, i) => <path key={l.op + i} d={d(pa)} className={l.op} />))}
            {job.analysis.cuts?.map((pa, i) => <path key={i} d={d(pa)} className="cut" />)}
            <text x={b.minX + off.x} y={H - b.maxY - off.y - 3} className="lbl">
              {(b.minX + off.x).toFixed(1)}, {(b.minY + off.y).toFixed(1)}
            </text>
          </g>
        )}

        {zone && (
          <rect className="zone" x={zone.x} y={H - zone.y - zone.h} width={zone.w} height={zone.h} />
        )}

        {machine.connected && (
          <g className="head" transform={`translate(${headPos.x} ${H - headPos.y})`}>
            <circle r={4} />
            <circle r={1.2} className={machine.spindle > 0 ? 'beam on' : 'beam'} />
          </g>
        )}
      </svg>
      {!job && <div className="bed-empty">Drop an SVG, image or G-code file here</div>}
    </div>
  )
}
