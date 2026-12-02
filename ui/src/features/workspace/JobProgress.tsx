import { useEffect, useState } from 'react'
import type { MachineState } from '../../lib/api'
import { fmtTime } from '../../lib/format'
import { ProgressBar } from '../../components'

export function JobProgress({ p, est }: { p: NonNullable<MachineState['program']>; est: number }) {
  const pct = p.total ? (p.acked / p.total) * 100 : 0
  const elapsed = (Date.now() - new Date(p.startedAt).getTime()) / 1000
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t) }, [])
  return (
    <div className="progress">
      <div className="row"><b>{p.paused ? 'Paused' : 'Burning'} · {p.name}</b><span className="grow" /><span>{pct.toFixed(0)} %</span></div>
      <ProgressBar value={pct} label="Job progress" />
      <div className="muted small">{fmtTime(elapsed)} elapsed{est ? ` · about ${fmtTime(est - elapsed)} left` : ''}</div>
    </div>
  )
}
