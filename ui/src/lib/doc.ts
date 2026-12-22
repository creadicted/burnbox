import type { Design, Point } from './api'

// The editable drawing: shapes in millimetres on the bed (Y up, origin at the
// bed corner). Each shape is a cut or a line engraving, like the layers the
// laser works with, and is stored as SVG with red (cut) or blue (engrave)
// strokes so it opens in Inkscape and reopens here.

export type DocOp = 'cut' | 'engrave'
export type DocObject = { id: string; op: DocOp } & (
  | { kind: 'rect'; x: number; y: number; w: number; h: number } // x, y: lower-left corner
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { kind: 'line'; a: Point; b: Point }
  | { kind: 'poly'; pts: Point[] } // anything else, e.g. the shapes of an imported SVG
)
export type Doc = { name: string; objects: DocObject[] }
export type Box = { minX: number; minY: number; maxX: number; maxY: number }
export type ShapeKind = 'rect' | 'ellipse' | 'line'

export const COLOR: Record<DocOp, string> = { cut: '#ff0000', engrave: '#0000ff' }
const ELLIPSE_STEPS = 96

let counter = 0
export const newId = () => `o${Date.now().toString(36)}${(counter++).toString(36)}`

/** The outline of a shape as a polyline, the way the laser will follow it. */
export function pathOf(o: DocObject): Point[] {
  switch (o.kind) {
    case 'rect':
      return [{ x: o.x, y: o.y }, { x: o.x + o.w, y: o.y }, { x: o.x + o.w, y: o.y + o.h }, { x: o.x, y: o.y + o.h }, { x: o.x, y: o.y }]
    case 'ellipse': {
      const pts: Point[] = []
      for (let i = 0; i < ELLIPSE_STEPS; i++) {
        const t = (i / ELLIPSE_STEPS) * 2 * Math.PI
        pts.push({ x: o.cx + o.rx * Math.cos(t), y: o.cy + o.ry * Math.sin(t) })
      }
      return [...pts, { ...pts[0] }]
    }
    case 'line': return [o.a, o.b]
    case 'poly': return o.pts
  }
}

export function bbox(o: DocObject): Box {
  if (o.kind === 'rect') return { minX: o.x, minY: o.y, maxX: o.x + o.w, maxY: o.y + o.h }
  if (o.kind === 'ellipse') return { minX: o.cx - o.rx, minY: o.cy - o.ry, maxX: o.cx + o.rx, maxY: o.cy + o.ry }
  return pathOf(o).reduce<Box>((b, p) => ({ minX: Math.min(b.minX, p.x), minY: Math.min(b.minY, p.y), maxX: Math.max(b.maxX, p.x), maxY: Math.max(b.maxY, p.y) }),
    { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity })
}

export function docBox(objects: DocObject[]): Box | null {
  if (!objects.length) return null
  return objects.map(bbox).reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) }))
}

export function translate(o: DocObject, dx: number, dy: number): DocObject {
  switch (o.kind) {
    case 'rect': return { ...o, x: o.x + dx, y: o.y + dy }
    case 'ellipse': return { ...o, cx: o.cx + dx, cy: o.cy + dy }
    case 'line': return { ...o, a: { x: o.a.x + dx, y: o.a.y + dy }, b: { x: o.b.x + dx, y: o.b.y + dy } }
    case 'poly': return { ...o, pts: o.pts.map((p) => ({ x: p.x + dx, y: p.y + dy })) }
  }
}

/** A shape dragged out from `a` to `b`; null when it would be too small to burn. `square` constrains it (square, circle, 45 degree line). */
export function shapeFromDrag(kind: ShapeKind, a: Point, b: Point, op: DocOp, square = false, min = 0.5): DocObject | null {
  let dx = b.x - a.x, dy = b.y - a.y
  if (square) {
    if (kind === 'line') {
      const len = Math.hypot(dx, dy), ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
      dx = len * Math.cos(ang); dy = len * Math.sin(ang)
    } else {
      const s = Math.max(Math.abs(dx), Math.abs(dy))
      dx = Math.sign(dx || 1) * s; dy = Math.sign(dy || 1) * s
    }
  }
  const id = newId()
  if (kind === 'line') {
    if (Math.hypot(dx, dy) < min) return null
    return { id, op, kind, a: { ...a }, b: { x: a.x + dx, y: a.y + dy } }
  }
  if (Math.abs(dx) < min || Math.abs(dy) < min) return null
  const x0 = Math.min(a.x, a.x + dx), y0 = Math.min(a.y, a.y + dy)
  if (kind === 'rect') return { id, op, kind, x: x0, y: y0, w: Math.abs(dx), h: Math.abs(dy) }
  return { id, op, kind, cx: x0 + Math.abs(dx) / 2, cy: y0 + Math.abs(dy) / 2, rx: Math.abs(dx) / 2, ry: Math.abs(dy) / 2 }
}

/** The design the server burns: line engravings first, then cuts. */
export function toDesign(doc: Doc): Design {
  const layers: Design['layers'] = []
  for (const op of ['engrave', 'cut'] as const) {
    const paths = doc.objects.filter((o) => o.op === op).map(pathOf)
    if (paths.length) layers.push({ op, paths })
  }
  return { name: doc.name, layers }
}

/** The shapes of an existing design (an imported SVG) as editable objects, placed where the job sits on the bed. */
export function fromDesign(d: Design, offset: Point): Doc {
  const objects: DocObject[] = []
  for (const l of d.layers) for (const pa of l.paths) {
    if (pa.length > 1) objects.push({ id: newId(), op: l.op, kind: 'poly', pts: pa.map((p) => ({ x: p.x + offset.x, y: p.y + offset.y })) })
  }
  return { name: d.name, objects }
}

/** Distance from `p` to the outline of a shape. */
function outlineDist(p: Point, pts: Point[]): number {
  let m = Infinity
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i]
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy
    const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0
    m = Math.min(m, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)))
  }
  return m
}

/** The shape under `p` (within `tol` mm of its outline); the one drawn last wins. */
export function hit(objects: DocObject[], p: Point, tol: number): string | null {
  let best: string | null = null, bd = tol
  for (let i = objects.length - 1; i >= 0; i--) {
    const d = outlineDist(p, pathOf(objects[i]))
    if (d <= bd) { best = objects[i].id; bd = d - 1e-9 } // a nearer outline of an earlier shape still beats a farther one
  }
  return best
}

const n = (v: number) => +v.toFixed(3)

/** The drawing as an SVG file sized to its shapes in millimetres, null when it is empty. */
export function toSvg(doc: Doc): string | null {
  const b = docBox(doc.objects)
  if (!b) return null
  const w = Math.max(b.maxX - b.minX, 0.1), h = Math.max(b.maxY - b.minY, 0.1)
  const X = (x: number) => n(x - b.minX), Y = (y: number) => n(b.maxY - y)
  const P = (p: Point) => `${X(p.x)},${Y(p.y)}`
  const body = doc.objects.map((o) => {
    const st = `fill="none" stroke="${COLOR[o.op]}" stroke-width="0.1"`
    switch (o.kind) {
      case 'rect': return `<rect x="${X(o.x)}" y="${Y(o.y + o.h)}" width="${n(o.w)}" height="${n(o.h)}" ${st}/>`
      case 'ellipse': return `<ellipse cx="${X(o.cx)}" cy="${Y(o.cy)}" rx="${n(o.rx)}" ry="${n(o.ry)}" ${st}/>`
      case 'line': return `<line x1="${X(o.a.x)}" y1="${Y(o.a.y)}" x2="${X(o.b.x)}" y2="${Y(o.b.y)}" ${st}/>`
      case 'poly': return `<polyline points="${o.pts.map(P).join(' ')}" ${st}/>`
    }
  })
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${n(w)}mm" height="${n(h)}mm" viewBox="0 0 ${n(w)} ${n(h)}">\n  ${body.join('\n  ')}\n</svg>\n`
}
