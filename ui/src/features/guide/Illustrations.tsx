import { energy, woodBurn } from './data'

/** Top view and cross-section of a burn in 3 mm plywood. */
export function EnergySvg({ power, speed, passes }: { power: number; speed: number; passes: number }) {
  const e = energy(power, speed, passes)
  const d = Math.min(1, e / 5), thr = e >= 5, w = 4 + Math.min(22, Math.sqrt(e) * 7), cx = 210
  const depth = thr ? 90 : d * 90
  return (
    <svg viewBox="0 0 420 150" role="img" aria-label="Top view and cross-section of a burn in 3 mm plywood">
      <rect x="20" y="8" width="380" height="22" fill="#d1ae80" rx="2" />
      <rect x="20" y={19 - Math.min(9, w / 4)} width="380" height={Math.min(18, w / 2)} fill={woodBurn(e)} opacity={Math.min(1, e * 8)} />
      {[0, 1, 2].map((i) => <rect key={i} x="20" y={46 + i * 30} width="380" height="30" fill={i % 2 ? '#b89263' : '#d1ae80'} />)}
      <path d={`M${cx - w / 2 - 3} 46 L${cx - w / 2 + (thr ? 0 : w / 4)} ${46 + depth} L${cx + w / 2 - (thr ? 0 : w / 4)} ${46 + depth} L${cx + w / 2 + 3} 46Z`} fill="#2b1607" opacity={Math.min(1, 0.3 + e)} />
      {depth > 1 && <path d={`M${cx - w / 2} 46 L${cx - w / 2 + (thr ? 1 : w / 3)} ${46 + depth - 1} L${cx + w / 2 - (thr ? 1 : w / 3)} ${46 + depth - 1} L${cx + w / 2} 46Z`} fill={thr ? '#0e0f11' : '#5a3212'} />}
      <path d={`M${cx} 136v8`} stroke="#ff4f00" strokeWidth="2" />
    </svg>
  )
}

export function IntervalSvg({ interval }: { interval: number }) {
  const g = interval * 40
  const lines = []
  for (let y = 6; y < 114; y += g) lines.push(<rect key={y} x="20" y={y.toFixed(1)} width="380" height="4" fill="#2b1607" opacity=".55" />)
  return (
    <svg viewBox="0 0 420 120" role="img" aria-label="Raster lines at the chosen interval, 3 mm high">
      <rect x="20" y="4" width="380" height="112" fill="#d1ae80" />
      {lines}
    </svg>
  )
}

export function OverscanSvg() {
  return (
    <svg viewBox="0 0 420 120" role="img" aria-label="Head runs past the image edges">
      <rect x="110" y="14" width="200" height="92" fill="#d1ae80" opacity=".25" />
      <rect x="40" y="14" width="70" height="92" fill="#4aa8ff" opacity=".1" />
      <rect x="310" y="14" width="70" height="92" fill="#4aa8ff" opacity=".1" />
      {[0, 1, 2, 3, 4, 5, 6].map((i) => {
        const y = 22 + i * 12
        return (
          <g key={i}>
            <path d={`M${i % 2 ? 380 : 40} ${y}H${i % 2 ? 40 : 380}`} stroke="#9a9ca3" strokeDasharray="3 4" />
            <path d={`M110 ${y}H310`} stroke="#ff4f00" strokeWidth="3" />
          </g>
        )
      })}
    </svg>
  )
}
