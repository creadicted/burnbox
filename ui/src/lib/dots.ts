// Finds the dots of the printed calibration mat in a camera snapshot and matches them to mat positions.
import { bedToCam, fitCamera, matPoint, type CameraCalibration, type MatGrid, type Pair, type Pt } from './calibration.ts'

export type Gray = { data: ArrayLike<number>; width: number; height: number }
export type Blob = Pt & { area: number }
export type Match = { i: number; j: number; cam: Pt }

/** Luminance from RGBA canvas data. */
export function toGray(rgba: Uint8ClampedArray, width: number, height: number): Gray {
  const data = new Uint8Array(width * height)
  for (let p = 0, q = 0; p < data.length; p++, q += 4) data[p] = (rgba[q] * 77 + rgba[q + 1] * 150 + rgba[q + 2] * 29) >> 8
  return { data, width, height }
}

const inside = (poly: Pt[], x: number, y: number) => {
  let c = false
  for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
    if ((poly[a].y > y) !== (poly[b].y > y) && x < ((poly[b].x - poly[a].x) * (y - poly[a].y)) / (poly[b].y - poly[a].y) + poly[a].x) c = !c
  }
  return c
}

/** Bright round blobs (light dots on a dark mat) inside `roi`, with a size near `expectedArea` px. */
export function findDots(g: Gray, roi: Pt[], expectedArea: number): Blob[] {
  const { width: W, height: H, data } = g
  const x0 = Math.max(0, Math.floor(Math.min(...roi.map((p) => p.x)))), x1 = Math.min(W - 1, Math.ceil(Math.max(...roi.map((p) => p.x))))
  const y0 = Math.max(0, Math.floor(Math.min(...roi.map((p) => p.y)))), y1 = Math.min(H - 1, Math.ceil(Math.max(...roi.map((p) => p.y))))
  const mask = new Uint8Array(W * H)
  const hist = new Array<number>(256).fill(0)
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inside(roi, x + 0.5, y + 0.5)) { mask[y * W + x] = 1; hist[data[y * W + x]]++ }
  // Otsu threshold between the dark mat and the light dots
  const total = hist.reduce((a, b) => a + b, 0)
  let sum = 0
  for (let t = 0; t < 256; t++) sum += t * hist[t]
  let wB = 0, sB = 0, best = -1, thr = 128
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (!wB) continue
    const wF = total - wB
    if (!wF) break
    sB += t * hist[t]
    const between = wB * wF * (sB / wB - (sum - sB) / wF) ** 2
    if (between > best) { best = between; thr = t }
  }
  const seen = new Uint8Array(W * H)
  const stack = new Int32Array(W * H)
  const out: Blob[] = []
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const s = y * W + x
    if (!mask[s] || seen[s] || data[s] <= thr) continue
    let sp = 0, n = 0, sx = 0, sy = 0, minX = x, maxX = x, minY = y, maxY = y
    stack[sp++] = s; seen[s] = 1
    while (sp) {
      const p = stack[--sp], px = p % W, py = (p - px) / W
      n++; sx += px; sy += py
      if (px < minX) minX = px; if (px > maxX) maxX = px; if (py < minY) minY = py; if (py > maxY) maxY = py
      for (const q of [p - 1, p + 1, p - W, p + W]) {
        if (q < 0 || q >= W * H || !mask[q] || seen[q] || data[q] <= thr) continue
        const qx = q % W
        if (Math.abs(qx - px) > 1) continue
        seen[q] = 1; stack[sp++] = q
      }
    }
    const bw = maxX - minX + 1, bh = maxY - minY + 1
    if (n < expectedArea * 0.35 || n > expectedArea * 2.2) continue
    if (Math.max(bw, bh) / Math.min(bw, bh) > 1.6 || n / (bw * bh) < 0.55) continue
    out.push({ x: sx / n + 0.5, y: sy / n + 0.5, area: n })
  }
  return out
}

/** Camera pixels per bed millimetre around the middle of the mat. */
export function pxPerMm(c: CameraCalibration, g: MatGrid): number {
  const m = matPoint(g, (g.cols - 1) / 2, (g.rows - 1) / 2)
  const a = bedToCam(c, m), b = bedToCam(c, { x: m.x + g.pitch, y: m.y })
  return Math.hypot(b.x - a.x, b.y - a.y) / g.pitch
}

/** Corners of the region that holds the dots, a little beyond the outer dots, in camera pixels. */
export function matRegion(c: CameraCalibration, g: MatGrid): Pt[] {
  const e = 0.8 * g.pitch
  const lo = matPoint(g, 0, 0), hi = matPoint(g, g.cols - 1, g.rows - 1)
  return [[lo.x - e, lo.y - e], [hi.x + e, lo.y - e], [hi.x + e, hi.y + e], [lo.x - e, hi.y + e]].map(([x, y]) => bedToCam(c, { x, y }))
}

/**
 * Starting from a rough fit (for example the four clicked corners), find every dot, give each its mat position
 * and refit. Repeats a few times because every refit predicts the dot positions more exactly.
 */
export function autoMatch(g: Gray, grid: MatGrid, dotMm: number, start: CameraCalibration): { fit: CameraCalibration; matches: Match[] } | null {
  let fit = start
  let matches: Match[] = []
  for (let round = 0; round < 4; round++) {
    const s = pxPerMm(fit, grid)
    const blobs = findDots(g, matchRegion(fit, grid), Math.PI * ((dotMm * s) / 2) ** 2)
    const reach = grid.pitch * s * (round === 0 ? 0.4 : 0.3)
    const claimed = new Map<number, { d: number; m: Match }>()
    for (let i = 0; i < grid.cols; i++) for (let j = 0; j < grid.rows; j++) {
      const p = bedToCam(fit, matPoint(grid, i, j))
      let bi = -1, bd = reach
      blobs.forEach((b, k) => { const d = Math.hypot(b.x - p.x, b.y - p.y); if (d < bd) { bd = d; bi = k } })
      if (bi < 0) continue
      const old = claimed.get(bi)
      if (!old || bd < old.d) claimed.set(bi, { d: bd, m: { i, j, cam: { x: blobs[bi].x, y: blobs[bi].y } } })
    }
    const found = [...claimed.values()].map((v) => v.m)
    if (found.length < 8) return matches.length ? { fit, matches } : null
    const pairs: Pair[] = found.map((m) => ({ cam: m.cam, bed: matPoint(grid, m.i, m.j) }))
    const next = fitCamera(pairs, start.size)
    if (!next) break
    fit = next; matches = found
  }
  return matches.length ? { fit, matches } : null
}

const matchRegion = matRegion
