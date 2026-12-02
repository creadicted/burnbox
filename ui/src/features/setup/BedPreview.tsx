export function BedPreview({ w, h, x, y }: { w: number; h: number; x: number; y: number }) {
  const cx = Math.min(Math.max(x, 0), w)
  const cy = Math.min(Math.max(y, 0), h)
  return (
    <div className="bed-preview">
      <svg viewBox={`-6 -6 ${w + 12} ${h + 12}`} role="img" aria-label="Work area preview">
        <rect x={0} y={0} width={w} height={h} className="bp-plate" />
        <g transform={`translate(0 ${h}) scale(1 -1)`}>
          <line x1={cx} y1={0} x2={cx} y2={h} className="bp-xhair" />
          <line x1={0} y1={cy} x2={w} y2={cy} className="bp-xhair" />
          <circle cx={cx} cy={cy} r={Math.max(w, h) / 60} className="bp-head" />
        </g>
      </svg>
      <div className="muted small">Work area {w} × {h} mm · head at X{x.toFixed(1)} Y{y.toFixed(1)}</div>
    </div>
  )
}
