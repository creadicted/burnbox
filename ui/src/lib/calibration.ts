// Camera calibration: maps pixels of the raw camera frame to bed millimetres.
//
// Model: normalise the pixel around the image centre, remove radial lens distortion
// (q = n * (1 + k1 r^2 + k2 r^4)), then apply a homography (perspective) to get bed mm.
// The fit uses the known positions of points on the printed calibration mat.

export type Pt = { x: number; y: number }
/** One matched point: where it appears in the camera frame (px) and where it really is on the bed (mm). */
export type Pair = { cam: Pt; bed: Pt }

export type CameraCalibration = {
  /** Size of the camera frame the points were picked on. */
  size: [number, number]
  /** Homography, row-major 3x3, from undistorted normalised coordinates to bed mm. */
  H: number[]
  k1: number
  k2: number
  /** Root-mean-square error of the fit in mm. */
  rms: number
  /** The mat and the picked dots the fit came from, kept so the calibration can be edited later. */
  grid?: MatGrid & { dot: number }
  points?: { i: number; j: number; x: number; y: number }[]
}

export type MatGrid = { cols: number; rows: number; pitch: number; originX: number; originY: number }
export const DEFAULT_GRID: MatGrid = { cols: 30, rows: 20, pitch: 10, originX: 0, originY: 0 }

/** Bed position (mm) of the mat point in column i, row j. Row 0 is the one nearest the bed origin. */
export const matPoint = (g: MatGrid, i: number, j: number): Pt => ({ x: g.originX + i * g.pitch, y: g.originY + j * g.pitch })

const norm = (p: Pt, [w, h]: [number, number]): Pt => {
  const s = Math.max(w, h) / 2
  return { x: (p.x - w / 2) / s, y: (p.y - h / 2) / s }
}

const undistort = (n: Pt, k1: number, k2: number): Pt => {
  const r2 = n.x * n.x + n.y * n.y
  const f = 1 + k1 * r2 + k2 * r2 * r2
  return { x: n.x * f, y: n.y * f }
}

const applyH = (H: number[], q: Pt): Pt => {
  const w = H[6] * q.x + H[7] * q.y + H[8]
  return { x: (H[0] * q.x + H[1] * q.y + H[2]) / w, y: (H[3] * q.x + H[4] * q.y + H[5]) / w }
}

/** Camera pixel to bed mm. */
export function camToBed(c: CameraCalibration, p: Pt): Pt {
  return applyH(c.H, undistort(norm(p, c.size), c.k1, c.k2))
}

export const invert3 = (m: number[]): number[] => {
  const [a, b, c, d, e, f, g, h, i] = m
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g
  const det = a * A + b * B + c * C
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det]
}

/**
 * Inverse of the radial model: finds n with n * (1 + k1 |n|^2 + k2 |n|^4) = q. It solves for the radius with
 * Newton's method, which keeps converging for strong distortion where a plain fixed-point loop drifts.
 */
export function distort(q: Pt, k1: number, k2: number): Pt {
  const rq = Math.hypot(q.x, q.y)
  if (rq < 1e-12) return { ...q }
  let r = rq
  for (let i = 0; i < 30; i++) {
    const r2 = r * r
    const g = r * (1 + k1 * r2 + k2 * r2 * r2) - rq
    const d = 1 + 3 * k1 * r2 + 5 * k2 * r2 * r2
    if (Math.abs(d) < 1e-9) break
    const step = g / d
    r = Math.max(0, r - step)
    if (Math.abs(step) < 1e-12) break
  }
  return { x: (q.x * r) / rq, y: (q.y * r) / rq }
}

/** Bed mm to camera pixel (inverts the homography, then puts the lens distortion back). */
export function bedToCam(c: CameraCalibration, p: Pt): Pt {
  const n = distort(applyH(invert3(c.H), p), c.k1, c.k2)
  const [w, h] = c.size
  const s = Math.max(w, h) / 2
  return { x: n.x * s + w / 2, y: n.y * s + h / 2 }
}

/**
 * A calibration only describes the camera it was made for: when the source changes the active profile is dropped
 * (the profiles themselves are kept, so they can be picked again).
 */
export function withSource<T extends { device?: string; url?: string; calibration?: CameraCalibration | null; activeCalibration?: string }>(cam: T, patch: Partial<T>): T {
  const next = { ...cam, ...patch }
  const same = (next.device ?? '') === (cam.device ?? '') && (next.url ?? '') === (cam.url ?? '')
  if (same) return next
  // null and '' rather than undefined: the server merges a saved config into the stored one, so a missing key would keep the old value
  return { ...next, calibration: null, activeCalibration: '' }
}

/** Solve A x = b by Gaussian elimination with partial pivoting. Returns null for a singular system. */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length
  const M = A.map((row, i) => [...row, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (Math.abs(M[p][c]) < 1e-12) return null
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c]
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]
    }
  }
  const x = new Array<number>(n).fill(0)
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n]
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]
    x[r] = s / M[r][r]
  }
  return x
}

/** Direct linear transform, h33 fixed to 1. Needs at least 4 points. Least squares through the normal equations. */
function homography(src: Pt[], dst: Pt[]): number[] | null {
  const AtA = Array.from({ length: 8 }, () => new Array<number>(8).fill(0))
  const Atb = new Array<number>(8).fill(0)
  const add = (row: number[], v: number) => {
    for (let i = 0; i < 8; i++) { Atb[i] += row[i] * v; for (let j = 0; j < 8; j++) AtA[i][j] += row[i] * row[j] }
  }
  src.forEach((s, i) => {
    const { x, y } = s, { x: X, y: Y } = dst[i]
    add([x, y, 1, 0, 0, 0, -x * X, -y * X], X)
    add([0, 0, 0, x, y, 1, -x * Y, -y * Y], Y)
  })
  const h = solve(AtA, Atb)
  return h ? [...h, 1] : null
}

const residuals = (pairs: Pair[], size: [number, number], H: number[], k1: number, k2: number): number[] => {
  const out: number[] = []
  for (const p of pairs) {
    const b = applyH(H, undistort(norm(p.cam, size), k1, k2))
    out.push(b.x - p.bed.x, b.y - p.bed.y)
  }
  return out
}

const rmsOf = (r: number[]) => Math.sqrt(r.reduce((s, v) => s + v * v, 0) / Math.max(1, r.length / 2))

/**
 * Fit the calibration from matched points. 4 points give a plain perspective fix; from 5 points the
 * first lens distortion term is fitted too and from 8 points the second. Returns null if the points
 * are degenerate (for example all on one line).
 */
export function fitCamera(pairs: Pair[], size: [number, number]): CameraCalibration | null {
  if (pairs.length < 4) return null
  const bed = pairs.map((p) => p.bed)
  const H0 = homography(pairs.map((p) => norm(p.cam, size)), bed)
  if (!H0 || H0.some((v) => !Number.isFinite(v))) return null
  const free = pairs.length >= 8 ? 2 : pairs.length >= 5 ? 1 : 0
  // Parameters: H[0..7] then k1, k2 (only the first `free` of them are optimised).
  let x = [...H0.slice(0, 8), 0, 0]
  const n = 8 + free
  const eval_ = (v: number[]) => residuals(pairs, size, [...v.slice(0, 8), 1], v[8], v[9])
  let r = eval_(x), cost = r.reduce((s, v) => s + v * v, 0)
  let lambda = 1e-3
  for (let iter = 0; iter < 80 && free > 0; iter++) {
    // numeric Jacobian
    const J: number[][] = r.map(() => new Array<number>(n).fill(0))
    for (let j = 0; j < n; j++) {
      const step = (j < 8 ? 1e-6 * Math.max(1, Math.abs(x[j])) : 1e-6)
      const xp = [...x]; xp[j] += step
      const rp = eval_(xp)
      for (let i = 0; i < r.length; i++) J[i][j] = (rp[i] - r[i]) / step
    }
    const JtJ = Array.from({ length: n }, (_, a) => Array.from({ length: n }, (_, b) => J.reduce((s, row) => s + row[a] * row[b], 0)))
    const Jtr = Array.from({ length: n }, (_, a) => J.reduce((s, row, i) => s + row[a] * r[i], 0))
    let improved = false
    for (let t = 0; t < 10; t++) {
      const A = JtJ.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lambda) + 1e-12 : v)))
      const d = solve(A, Jtr.map((v) => -v))
      if (!d) { lambda *= 10; continue }
      const xn = [...x]; for (let j = 0; j < n; j++) xn[j] += d[j]
      const rn = eval_(xn), cn = rn.reduce((s, v) => s + v * v, 0)
      if (Number.isFinite(cn) && cn < cost) {
        const small = cost - cn < 1e-12 * Math.max(1, cost)
        x = xn; r = rn; cost = cn; lambda = Math.max(1e-9, lambda / 5); improved = !small
        break
      }
      lambda *= 10
    }
    if (!improved) break
  }
  const H = [...x.slice(0, 8), 1]
  if (H.some((v) => !Number.isFinite(v))) return null
  return { size, H, k1: x[8], k2: x[9], rms: rmsOf(r) }
}

/**
 * The same picked dots for a camera picture of another size: scaled when the shape (aspect ratio) is the same,
 * null when it is not and the dots cannot be carried over.
 */
export function rescaleDots<T extends { x: number; y: number }>(pts: T[], from: [number, number], to: [number, number]): T[] | null {
  if (from[0] === to[0] && from[1] === to[1]) return pts
  const a = from[0] / from[1]
  if (Math.abs(a - to[0] / to[1]) > a * 0.01) return null
  return pts.map((p) => ({ ...p, x: (p.x * to[0]) / from[0], y: (p.y * to[1]) / from[1] }))
}
