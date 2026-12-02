import './ProgressBar.css'

export interface ProgressBarProps {
  /** 0 to 100. Ignored when `segments` is given. */
  value?: number
  /** Two or more parts side by side, each 0 to 100 with its own colour. Used for engrave then cut. */
  segments?: { value: number; tone?: 'laser' | 'engrave'; grow?: number }[]
  label?: string
}

export function ProgressBar({ value = 0, segments, label }: ProgressBarProps) {
  const parts = segments ?? [{ value, tone: 'laser' as const }]
  const total = parts.reduce((a, p) => a + (p.grow ?? 1), 0)
  const pct = parts.reduce((a, p) => a + Math.min(100, Math.max(0, p.value)) * (p.grow ?? 1), 0) / total
  return (
    <div className="bb-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
      {parts.map((p, i) => (
        <div key={i} style={{ flex: p.grow ?? 1 }}>
          <i className={p.tone === 'engrave' ? 'engrave' : undefined} style={{ width: `${Math.min(100, Math.max(0, p.value))}%` }} />
        </div>
      ))}
    </div>
  )
}
