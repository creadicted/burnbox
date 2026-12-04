export function fmtTime(s: number) {
  s = Math.max(0, Math.round(s))
  const m = Math.floor(s / 60)
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m > 0 ? `${m} min ${s % 60} s` : `${s} s`
}

/** A speed in mm/min as mm/s, as burned next to the test grid rows: whole numbers from 10 mm/s up, one decimal below. */
export function fmtSpeed(mmPerMin: number) {
  const v = mmPerMin / 60
  return v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10)
}
