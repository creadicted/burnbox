import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bedToCam, camToBed, fitCamera, matPoint, DEFAULT_GRID, type CameraCalibration, type Pair } from '../src/lib/calibration.ts'

// A made-up camera: a bit of perspective and barrel distortion, 640x480 frame.
const truth: CameraCalibration = {
  size: [640, 480],
  H: [160, 12, 150, 8, -110, 105, 0.02, 0.05, 1],
  k1: -0.18, k2: 0.04, rms: 0,
}

function samples(pts: [number, number][], noisePx = 0): Pair[] {
  let seed = 7
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5) * 2 * noisePx
  return pts.map(([i, j]) => {
    const bed = matPoint(DEFAULT_GRID, i, j)
    const c = bedToCam(truth, bed)
    return { bed, cam: { x: c.x + rnd(), y: c.y + rnd() } }
  })
}

const corners: [number, number][] = [[0, 0], [29, 0], [29, 19], [0, 19]]
const extra: [number, number][] = [[15, 0], [15, 19], [0, 10], [29, 10], [15, 10], [7, 5], [22, 14]]

test('bedToCam inverts camToBed', () => {
  const p = { x: 123, y: 77 }
  const back = camToBed(truth, bedToCam(truth, p))
  assert.ok(Math.hypot(back.x - p.x, back.y - p.y) < 1e-6)
})

test('4 corners fit exactly as a plain perspective', () => {
  const f = fitCamera(samples(corners), [640, 480])!
  assert.ok(f.rms < 1e-6, `rms ${f.rms}`)
  assert.equal(f.k1, 0)
})

test('lens distortion is recovered from 11 points', () => {
  const f = fitCamera(samples([...corners, ...extra]), [640, 480])!
  assert.ok(f.rms < 0.01, `rms ${f.rms}`)
  for (const [i, j] of [[3, 3], [25, 4], [10, 17], [20, 12]]) {
    const bed = matPoint(DEFAULT_GRID, i, j)
    const b = camToBed(f, bedToCam(truth, bed))
    assert.ok(Math.hypot(b.x - bed.x, b.y - bed.y) < 0.2, `point ${i},${j} off by ${Math.hypot(b.x - bed.x, b.y - bed.y)} mm`)
  }
})

test('click noise of 1 px stays below 1 mm', () => {
  const f = fitCamera(samples([...corners, ...extra], 1), [640, 480])!
  const b = camToBed(f, bedToCam(truth, { x: 150, y: 100 }))
  assert.ok(Math.hypot(b.x - 150, b.y - 100) < 1, `off by ${Math.hypot(b.x - 150, b.y - 100)} mm`)
})

test('degenerate points return null', () => {
  assert.equal(fitCamera(samples([[0, 0], [1, 0], [2, 0], [3, 0]]), [640, 480]), null)
})

test('strong lens distortion round-trips to a fraction of a pixel', () => {
  for (const [k1, k2] of [[0.5, 0.1], [-0.3, 0.05], [0.8, 0.3]]) {
    const strong: CameraCalibration = { ...truth, k1, k2 }
    for (const px of [[1152, 616], [20, 30], [640, 360], [1270, 10], [100, 700]]) {
      const bed = camToBed(strong, { x: px[0], y: px[1] })
      const back = bedToCam(strong, bed)
      assert.ok(Math.hypot(back.x - px[0], back.y - px[1]) < 0.01, `k=${k1},${k2} at ${px}: off by ${Math.hypot(back.x - px[0], back.y - px[1])} px`)
    }
  }
})

test('withSource keeps the calibration only while the camera source is unchanged', async () => {
  const { withSource } = await import('../src/lib/calibration.ts')
  const cam = { device: '/dev/video0', url: '', calibration: truth, activeCalibration: 'a' }
  assert.equal(withSource(cam, { device: '/dev/video0', url: '' }).calibration, truth)
  assert.equal(withSource(cam, { device: '/dev/video0', url: '' }).activeCalibration, 'a')
  assert.equal(withSource(cam, { device: '/dev/video2', url: '' }).calibration, null)
  assert.equal(withSource(cam, { device: '/dev/video2', url: '' }).activeCalibration, '')
  assert.equal(withSource(cam, { device: '', url: 'http://x/stream' }).calibration, null)
})

test('rescaleDots scales for the same shape and refuses another shape', async () => {
  const { rescaleDots } = await import('../src/lib/calibration.ts')
  const pts = [{ x: 100, y: 50, tag: 'a' }]
  assert.deepEqual(rescaleDots(pts, [640, 360], [1280, 720]), [{ x: 200, y: 100, tag: 'a' }])
  assert.equal(rescaleDots(pts, [640, 360], [640, 360]), pts)
  assert.equal(rescaleDots(pts, [640, 480], [1280, 720]), null)
})
