import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bedToCam, camToBed, fitCamera, matPoint, DEFAULT_GRID, type CameraCalibration } from '../src/lib/calibration.ts'
import { autoMatch, type Gray } from '../src/lib/dots.ts'

const truth: CameraCalibration = { size: [1280, 720], H: [235, 10, 150, 6, -215, 105, 0.01, 0.04, 1], k1: -0.1, k2: 0.02, rms: 0 }

function render(): Gray {
  const { size: [w, h] } = truth
  const data = new Uint8Array(w * h).fill(25)
  const r = 3.1 * (bedToCam(truth, { x: 10, y: 0 }).x - bedToCam(truth, { x: 0, y: 0 }).x) / 10 // 6.2 mm dots
  for (let i = 0; i < 30; i++) for (let j = 0; j < 20; j++) {
    const c = bedToCam(truth, matPoint(DEFAULT_GRID, i, j))
    for (let y = Math.floor(c.y - r - 1); y <= c.y + r + 1; y++) for (let x = Math.floor(c.x - r - 1); x <= c.x + r + 1; x++) {
      if (x >= 0 && y >= 0 && x < w && y < h && Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y) <= r) data[y * w + x] = 200
    }
  }
  return { data, width: w, height: h }
}

test('finds all 600 dots from four rough corners', () => {
  const g = render()
  const corners: [number, number][] = [[0, 0], [29, 0], [29, 19], [0, 19]]
  // clicks are off by a few pixels, like a hand would be
  const pairs = corners.map(([i, j], k) => { const b = matPoint(DEFAULT_GRID, i, j), c = bedToCam(truth, b); return { bed: b, cam: { x: c.x + (k % 2 ? 3 : -3), y: c.y + (k < 2 ? 2 : -2) } } })
  const start = fitCamera(pairs, truth.size)!
  const res = autoMatch(g, DEFAULT_GRID, 6.15, start)!
  assert.ok(res, 'no result')
  assert.equal(res.matches.length, 600)
  for (const [i, j] of [[3, 3], [25, 4], [10, 17]]) {
    const bed = matPoint(DEFAULT_GRID, i, j)
    const b = camToBed(res.fit, bedToCam(truth, bed))
    assert.ok(Math.hypot(b.x - bed.x, b.y - bed.y) < 0.3, `point ${i},${j}`)
  }
  assert.ok(res.fit.rms < 0.3, `rms ${res.fit.rms}`)
})
