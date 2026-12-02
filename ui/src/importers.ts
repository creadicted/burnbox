import type { Design, Point } from './api'

// ---------- SVG ----------

export type SvgShape = { color: string; paths: Point[][] }
export type ParsedSvg = { name: string; width: number; height: number; shapes: SvgShape[]; colors: string[] }

const MM_PER: Record<string, number> = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, '': 25.4 / 96 }

function lengthMM(v: string | null): number | null {
  if (!v) return null
  const m = /^\s*([\d.]+)\s*(mm|cm|in|pt|pc|px)?\s*$/.exec(v)
  if (!m) return null
  return parseFloat(m[1]) * MM_PER[m[2] ?? '']
}

// Flattens every shape of an SVG into polylines in millimetres, Y up, with
// the bottom-left of the drawing at 0,0. Uses the browser's own SVG engine so
// transforms, units and CSS all behave like in a browser.
export function parseSvg(name: string, text: string): ParsedSvg {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const svg = doc.documentElement as unknown as SVGSVGElement
  if (svg.nodeName !== 'svg') throw new Error('Not an SVG file')
  const vb = svg.getAttribute('viewBox')?.split(/[\s,]+/).map(Number)
  let wmm = lengthMM(svg.getAttribute('width'))
  let hmm = lengthMM(svg.getAttribute('height'))
  if (wmm == null || hmm == null) {
    if (!vb || vb.length !== 4) throw new Error('SVG has no size: add width/height in mm')
    wmm = wmm ?? vb[2] * MM_PER.px
    hmm = hmm ?? vb[3] * MM_PER.px
  }
  // Make one user unit of the outer viewport equal to one millimetre.
  svg.setAttribute('width', String(wmm))
  svg.setAttribute('height', String(hmm))
  if (!vb) svg.setAttribute('viewBox', `0 0 ${(wmm / MM_PER.px).toFixed(4)} ${(hmm / MM_PER.px).toFixed(4)}`)

  const host = document.createElement('div')
  host.style.cssText = 'position:absolute;left:-10000px;top:0;opacity:0;pointer-events:none'
  const live = document.importNode(svg, true) as SVGSVGElement
  host.appendChild(live)
  document.body.appendChild(host)
  try {
    const shapes: SvgShape[] = []
    const els = live.querySelectorAll<SVGGeometryElement>('path,rect,circle,ellipse,line,polyline,polygon')
    for (const el of els) {
      if (el.closest('defs,clipPath,mask,symbol,marker')) continue
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const color = normColor(cs.stroke !== 'none' ? cs.stroke : cs.fill)
      if (!color) continue
      const m = el.getCTM()
      if (!m) continue
      const local = flatten(el)
      const paths = local
        .map((pts) => pts.map((p) => toMM(p, m, hmm!)))
        .map((pts) => simplify(pts, 0.01))
        .filter((pts) => pts.length > 1)
      if (paths.length) shapes.push({ color, paths })
    }
    // Move the drawing so its bounding box starts at 0,0.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const s of shapes) for (const pa of s.paths) for (const p of pa) {
      minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y)
    }
    if (!shapes.length) throw new Error('No shapes found in the SVG')
    for (const s of shapes) for (const pa of s.paths) for (const p of pa) { p.x -= minX; p.y -= minY }
    const colors = [...new Set(shapes.map((s) => s.color))]
    return { name, width: maxX - minX, height: maxY - minY, shapes, colors }
  } finally {
    host.remove()
  }
}

function toMM(p: DOMPoint | Point, m: DOMMatrix, hmm: number): Point {
  const q = new DOMPoint(p.x, p.y).matrixTransform(m)
  return { x: q.x, y: hmm - q.y }
}

function normColor(c: string): string | null {
  if (!c || c === 'none' || c.startsWith('url(')) return null
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(c)
  if (!m) return c
  if (m[4] !== undefined && parseFloat(m[4]) === 0) return null
  return '#' + [m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, '0')).join('')
}

export function looksRed(hex: string): boolean {
  const m = /^#(..)(..)(..)$/.exec(hex)
  if (!m) return false
  const [r, g, b] = m.slice(1).map((v) => parseInt(v, 16))
  return r > 180 && g < 90 && b < 90
}

// Returns polylines in the element's own coordinates.
function flatten(el: SVGGeometryElement): Point[][] {
  const tag = el.tagName.toLowerCase()
  const num = (a: string) => parseFloat(el.getAttribute(a) ?? '0') || 0
  switch (tag) {
    case 'line':
      return [[{ x: num('x1'), y: num('y1') }, { x: num('x2'), y: num('y2') }]]
    case 'polyline':
    case 'polygon': {
      const nums = (el.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(Number)
      const pts: Point[] = []
      for (let i = 0; i + 1 < nums.length; i += 2) pts.push({ x: nums[i], y: nums[i + 1] })
      if (tag === 'polygon' && pts.length) pts.push({ ...pts[0] })
      return [pts]
    }
    case 'rect': {
      if (num('rx') || num('ry')) return [sample(el)]
      const x = num('x'), y = num('y'), w = num('width'), h = num('height')
      return [[{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }, { x, y }]]
    }
    case 'path':
      return splitPath(el.getAttribute('d') ?? '').flatMap((d) => {
        const poly = straightPath(d)
        if (poly) return [poly]
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
        p.setAttribute('d', d)
        el.parentNode!.appendChild(p)
        try { return [sample(p)] } finally { p.remove() }
      })
    default:
      return [sample(el)]
  }
}

function sample(el: SVGGeometryElement, step = 0.1): Point[] {
  const len = el.getTotalLength()
  if (!len) return []
  const n = Math.max(8, Math.ceil(len / step))
  const pts: Point[] = []
  for (let i = 0; i <= n; i++) {
    const p = el.getPointAtLength((len * i) / n)
    pts.push({ x: p.x, y: p.y })
  }
  return pts
}

const TOKEN = /([MmLlHhVvCcSsQqTtAaZz])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g

// Splits path data into subpaths with absolute starting points, so each
// subpath is cut on its own instead of joined by a stray line.
function splitPath(d: string): string[] {
  const toks = [...d.matchAll(TOKEN)].map((m) => m[0])
  const out: string[] = []
  let cur: string[] = []
  let start = { x: 0, y: 0 }
  let pos = { x: 0, y: 0 }
  let cmd = ''
  const flush = () => { if (cur.length) out.push(cur.join(' ')) ; cur = [] }
  let i = 0
  const n = () => parseFloat(toks[i++])
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++]
    else if (!cmd) { i++; continue }
    const rel = cmd === cmd.toLowerCase()
    const c = cmd.toUpperCase()
    switch (c) {
      case 'M': {
        const x = n(), y = n()
        pos = rel ? { x: pos.x + x, y: pos.y + y } : { x, y }
        start = { ...pos }
        flush()
        cur.push(`M ${pos.x} ${pos.y}`)
        cmd = rel ? 'l' : 'L' // further pairs are line-tos
        break
      }
      case 'Z':
        cur.push('Z')
        pos = { ...start }
        break
      case 'L': case 'T': {
        const x = n(), y = n()
        cur.push(`${cmd} ${x} ${y}`)
        pos = rel ? { x: pos.x + x, y: pos.y + y } : { x, y }
        break
      }
      case 'H': { const x = n(); cur.push(`${cmd} ${x}`); pos.x = rel ? pos.x + x : x; break }
      case 'V': { const y = n(); cur.push(`${cmd} ${y}`); pos.y = rel ? pos.y + y : y; break }
      case 'C': {
        const a = [n(), n(), n(), n(), n(), n()]
        cur.push(`${cmd} ${a.join(' ')}`)
        pos = rel ? { x: pos.x + a[4], y: pos.y + a[5] } : { x: a[4], y: a[5] }
        break
      }
      case 'S': case 'Q': {
        const a = [n(), n(), n(), n()]
        cur.push(`${cmd} ${a.join(' ')}`)
        pos = rel ? { x: pos.x + a[2], y: pos.y + a[3] } : { x: a[2], y: a[3] }
        break
      }
      case 'A': {
        const a = [n(), n(), n(), n(), n(), n(), n()]
        cur.push(`${cmd} ${a.join(' ')}`)
        pos = rel ? { x: pos.x + a[5], y: pos.y + a[6] } : { x: a[5], y: a[6] }
        break
      }
      default:
        i++
    }
    if (toks.length && i > toks.length) break
  }
  flush()
  return out
}

// Exact vertices for subpaths made of straight lines only; null otherwise.
function straightPath(d: string): Point[] | null {
  const toks = [...d.matchAll(TOKEN)].map((m) => m[0])
  if (toks.some((t) => /[CcSsQqTtAa]/.test(t))) return null
  const pts: Point[] = []
  let pos = { x: 0, y: 0 }, start = pos, cmd = '', i = 0
  const n = () => parseFloat(toks[i++])
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) cmd = toks[i++]
    const rel = cmd === cmd.toLowerCase()
    switch (cmd.toUpperCase()) {
      case 'M': case 'L': {
        const x = n(), y = n()
        pos = rel ? { x: pos.x + x, y: pos.y + y } : { x, y }
        if (cmd.toUpperCase() === 'M') start = pos
        break
      }
      case 'H': { const x = n(); pos = { x: rel ? pos.x + x : x, y: pos.y }; break }
      case 'V': { const y = n(); pos = { x: pos.x, y: rel ? pos.y + y : y }; break }
      case 'Z': pos = start; break
      default: return null
    }
    pts.push(pos)
  }
  return pts
}

// Ramer–Douglas–Peucker line simplification.
function simplify(pts: Point[], tol: number): Point[] {
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const stack: [number, number][] = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    let best = -1, bestD = tol
    const A = pts[a], B = pts[b]
    const dx = B.x - A.x, dy = B.y - A.y
    const L = Math.hypot(dx, dy)
    for (let i = a + 1; i < b; i++) {
      const P = pts[i]
      const d = L === 0 ? Math.hypot(P.x - A.x, P.y - A.y) : Math.abs(dy * P.x - dx * P.y + B.x * A.y - B.y * A.x) / L
      if (d > bestD) { bestD = d; best = i }
    }
    if (best >= 0) { keep[best] = 1; stack.push([a, best], [best, b]) }
  }
  return pts.filter((_, i) => keep[i])
}

export function svgToDesign(svg: ParsedSvg, ops: Record<string, 'cut' | 'engrave' | 'skip'>): Design {
  const cut: Point[][] = [], engrave: Point[][] = []
  for (const s of svg.shapes) {
    const op = ops[s.color]
    if (op === 'cut') cut.push(...s.paths)
    else if (op === 'engrave') engrave.push(...s.paths)
  }
  const layers: Design['layers'] = []
  if (engrave.length) layers.push({ op: 'engrave', paths: engrave })
  if (cut.length) layers.push({ op: 'cut', paths: cut })
  return { name: svg.name, layers }
}

// ---------- Images ----------

export type ImageSettings = { widthMM: number; invert: boolean; threshold: number; dither: boolean }

export async function loadImage(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  const img = new Image()
  img.src = url
  await img.decode()
  return img
}

// Converts an image to a 1-bit bitmap at the engrave line interval and
// returns the design plus a preview data URL.
export function imageToDesign(name: string, img: HTMLImageElement, s: ImageSettings, lineInterval: number): { design: Design; preview: string; heightMM: number } {
  const heightMM = (s.widthMM * img.naturalHeight) / img.naturalWidth
  const w = Math.max(1, Math.round(s.widthMM / lineInterval))
  const h = Math.max(1, Math.round(heightMM / lineInterval))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, 0, 0, w, h)
  const px = ctx.getImageData(0, 0, w, h)
  const gray = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const a = px.data[i * 4 + 3] / 255
    let g = (0.299 * px.data[i * 4] + 0.587 * px.data[i * 4 + 1] + 0.114 * px.data[i * 4 + 2]) * a + 255 * (1 - a)
    if (s.invert) g = 255 - g
    gray[i] = g
  }
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    const old = gray[i]
    const on = old < s.threshold
    out[i] = on ? 255 : 0
    if (s.dither) { // Floyd–Steinberg
      const err = old - (on ? 0 : 255)
      if (x + 1 < w) gray[i + 1] += (err * 7) / 16
      if (y + 1 < h) {
        if (x > 0) gray[i + w - 1] += (err * 3) / 16
        gray[i + w] += (err * 5) / 16
        if (x + 1 < w) gray[i + w + 1] += err / 16
      }
    }
  }
  for (let i = 0; i < w * h; i++) {
    // Burned pixels in the engrave color, the rest transparent.
    px.data[i * 4] = 0x5a
    px.data[i * 4 + 1] = 0xa9
    px.data[i * 4 + 2] = 0xff
    px.data[i * 4 + 3] = out[i] ? 255 : 0
  }
  ctx.putImageData(px, 0, 0)
  let bin = ''
  for (let i = 0; i < out.length; i += 0x8000) bin += String.fromCharCode(...out.subarray(i, i + 0x8000))
  return {
    design: { name, layers: [], raster: { x: 0, y: 0, width: w, height: h, pixelSize: lineInterval, data: btoa(bin) } },
    preview: canvas.toDataURL('image/png'),
    heightMM: h * lineInterval,
  }
}
