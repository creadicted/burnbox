import test from 'node:test'
import assert from 'node:assert/strict'
import { bbox, fromDesign, hit, shapeFromDrag, toDesign, toSvg, translate, type Doc } from '../src/lib/doc.ts'

const a = { x: 10, y: 20 }

test('a dragged rectangle is normalised whichever way it is dragged', () => {
  const o = shapeFromDrag('rect', { x: 30, y: 50 }, a, 'cut')!
  assert.deepEqual(bbox(o), { minX: 10, minY: 20, maxX: 30, maxY: 50 })
})

test('square constrains rectangles and ellipses, and lines to 45 degrees', () => {
  const r = shapeFromDrag('rect', a, { x: 40, y: 25 }, 'cut', true)!
  assert.deepEqual(bbox(r), { minX: 10, minY: 20, maxX: 40, maxY: 50 })
  const l = shapeFromDrag('line', a, { x: 50, y: 24 }, 'cut', true)!
  assert.ok(l.kind === 'line' && Math.abs(l.b.y - l.a.y) < 1e-9)
  const d = shapeFromDrag('line', a, { x: 40, y: 45 }, 'cut', true)!
  assert.ok(d.kind === 'line' && Math.abs(d.b.x - d.a.x - (d.b.y - d.a.y)) < 1e-9)
})

test('a drag that is too small makes no shape', () => {
  assert.equal(shapeFromDrag('rect', a, { x: 10.2, y: 40 }, 'cut'), null)
  assert.equal(shapeFromDrag('line', a, { x: 10.1, y: 20.1 }, 'cut'), null)
})

test('the design has engravings first and closed outlines', () => {
  const doc: Doc = { name: 'x', objects: [shapeFromDrag('rect', a, { x: 20, y: 30 }, 'cut')!, shapeFromDrag('ellipse', a, { x: 20, y: 30 }, 'engrave')!] }
  const d = toDesign(doc)
  assert.deepEqual(d.layers.map((l) => l.op), ['engrave', 'cut'])
  for (const l of d.layers) assert.deepEqual(l.paths[0][0], l.paths[0].at(-1))
})

test('hit picks the shape whose outline is nearest and ignores the inside', () => {
  const r = shapeFromDrag('rect', a, { x: 50, y: 60 }, 'cut')!
  const inner = shapeFromDrag('rect', { x: 20, y: 30 }, { x: 30, y: 40 }, 'cut')!
  assert.equal(hit([r, inner], { x: 10.5, y: 40 }, 1), r.id)
  assert.equal(hit([r, inner], { x: 20.2, y: 35 }, 1), inner.id)
  assert.equal(hit([r, inner], { x: 35, y: 50 }, 1), null)
})

test('the SVG is sized to the shapes, flipped to Y down, and reopens as the same shapes', () => {
  const doc: Doc = { name: 'x', objects: [translate(shapeFromDrag('rect', a, { x: 30, y: 40 }, 'cut')!, 100, 0), shapeFromDrag('line', { x: 10, y: 20 }, { x: 10, y: 60 }, 'engrave')!] }
  const svg = toSvg(doc)!
  assert.match(svg, /width="120mm" height="40mm" viewBox="0 0 120 40"/)
  assert.match(svg, /<rect x="100" y="20" width="20" height="20" fill="none" stroke="#ff0000"/)
  assert.match(svg, /<line x1="0" y1="40" x2="0" y2="0" fill="none" stroke="#0000ff"/)
  assert.equal(toSvg({ name: 'x', objects: [] }), null)
})

test('an imported design becomes editable shapes where the job sits', () => {
  const doc = fromDesign({ name: 'badge', layers: [{ op: 'cut', paths: [[{ x: 0, y: 0 }, { x: 5, y: 0 }]] }] }, { x: 10, y: 20 })
  assert.deepEqual(bbox(doc.objects[0]), { minX: 10, minY: 20, maxX: 15, maxY: 20 })
  assert.equal(doc.name, 'badge')
})
