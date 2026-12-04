import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bedToCam, matPoint, DEFAULT_GRID, type CameraCalibration } from '../src/lib/calibration.ts'
import { calibrationTable, checkOrientation, relabel, suggestOrientation, type PlacedDot } from '../src/lib/orientation.ts'

// A camera that sees the bed with front and back swapped (a mirrored picture), 1280x720.
const truth: CameraCalibration = { size: [1280, 720], H: [235, 10, 150, 6, -215, 105, 0.01, 0.04, 1], k1: -0.1, k2: 0.02, rms: 0 }
const g = { ...DEFAULT_GRID, originX: 5, originY: 10 }

// The picture as the camera really shows the mat, then labelled the way a person would who assumes
// the lower-left dot in the picture is the front-left one: rows numbered the wrong way round.
function picked(wrongRows: boolean): PlacedDot[] {
  const out: PlacedDot[] = []
  for (const [i, j] of [[0, 0], [29, 0], [29, 19], [0, 19], [15, 0], [15, 19], [0, 10], [29, 10], [15, 10], [7, 5], [22, 5], [22, 14], [7, 14]]) {
    const cam = bedToCam(truth, matPoint(g, i, j))
    out.push({ i, j: wrongRows ? g.rows - 1 - j : j, cam })
  }
  return out
}

test('relabel is its own inverse', () => {
  const d = picked(false)
  assert.deepEqual(relabel(relabel(d, g, { fx: true, fy: true }), g, { fx: true, fy: true }), d)
})

test('the laser tells right labelling from flipped rows', () => {
  const head = { x: 5, y: 10 } // the controller says the head is at the front-left dot
  const headPx = bedToCam(truth, head) // and the camera really shows it there
  const right = suggestOrientation(checkOrientation(picked(false), g, truth.size, head, headPx))
  assert.equal(right.change, false, 'correct labelling must not be changed')
  const wrong = suggestOrientation(checkOrientation(picked(true), g, truth.size, head, headPx))
  assert.equal(wrong.change, true, 'flipped rows must be noticed')
  assert.deepEqual([wrong.best.flip.fx, wrong.best.flip.fy], [false, true])
  assert.ok(wrong.best.distMm < 1, `best fix leaves ${wrong.best.distMm} mm`)
})

test('the table lists every dot with its error', () => {
  const d = picked(false)
  const txt = calibrationTable({ name: 'Test', source: '/dev/video0', size: truth.size, grid: g, dotMm: 6.15, fit: truth, dots: d, laser: { x: 5, y: 10, homed: true } })
  const lines = txt.split('\n')
  assert.match(lines[0], /Test/)
  assert.ok(lines.some((l) => l === 'column,row,X_mm,Y_mm,px_x,px_y,error_mm'))
  assert.equal(lines.filter((l) => /^\d+,\d+,/.test(l)).length, d.length)
  assert.match(txt, /laser \(bed\): X 5\.00 Y 10\.00, homed, appears at px/)
})
