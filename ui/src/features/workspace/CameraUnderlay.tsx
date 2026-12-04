import { useEffect, useRef, useState } from 'react'
import { invert3, type CameraCalibration } from '../../lib/calibration'

const VERT = `attribute vec2 p; varying vec2 uv; void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`
// For every pixel of the bed, find where it is in the camera frame (inverse homography, then put the lens distortion back).
const FRAG = `precision highp float;
varying vec2 uv;
uniform sampler2D tex;
uniform mat3 hinv;
uniform vec2 bed;
uniform vec2 size;
uniform vec2 k;
uniform float gray;
void main(){
  vec3 q = hinv * vec3(uv.x * bed.x, uv.y * bed.y, 1.0);
  vec2 qu = q.xy / q.z;
  // radius of the distorted point: Newton's method on r * (1 + k1 r^2 + k2 r^4) = |qu|
  float rq = length(qu);
  float r = rq;
  for (int i = 0; i < 30; i++) {
    float r2 = r * r;
    float g = r * (1.0 + k.x * r2 + k.y * r2 * r2) - rq;
    float d = 1.0 + 3.0 * k.x * r2 + 5.0 * k.y * r2 * r2;
    if (abs(d) < 1e-6) break;
    r = max(r - g / d, 0.0);
  }
  vec2 n = rq > 1e-9 ? qu * (r / rq) : qu;
  vec2 px = n * (max(size.x, size.y) * 0.5) + size * 0.5;
  vec2 t = px / size;
  if (t.x < 0.0 || t.y < 0.0 || t.x > 1.0 || t.y > 1.0) { gl_FragColor = vec4(0.0); return; }
  vec4 c = texture2D(tex, t);
  if (gray > 0.5) c.rgb = vec3(dot(c.rgb, vec3(0.299, 0.587, 0.114)));
  gl_FragColor = vec4(c.rgb, 1.0);
}`

/**
 * The camera picture re-rendered in bed millimetres: lens distortion removed and perspective corrected,
 * so it fills its parent exactly like the bed does. Falls back to the plain picture if the browser
 * refuses to use the stream as a texture (a network camera on another origin) or has no WebGL.
 */
export function CameraUnderlay({ src, cal, bedW, bedH, gray, width, height, onFallback }: {
  src: string; cal: CameraCalibration; bedW: number; bedH: number; gray: boolean; width: number; height: number
  /** Called with why the calibration could not be applied (the picture is then the raw one), and with null when it is applied. */
  onFallback?: (reason: string | null) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const img = useRef<HTMLImageElement>(null)
  const [fallback, setFallback] = useState<string | null>(null)
  const plain = fallback !== null
  const report = useRef(onFallback)
  useEffect(() => { report.current = onFallback })
  useEffect(() => { report.current?.(fallback) }, [fallback])
  useEffect(() => () => report.current?.(null), [])
  const live = useRef({ cal, bedW, bedH, gray })
  useEffect(() => { live.current = { cal, bedW, bedH, gray } })

  useEffect(() => {
    const cv = canvas.current, im = img.current
    const gl = cv?.getContext('webgl', { premultipliedAlpha: false })
    if (!cv || !im || !gl) { setFallback('this browser cannot use WebGL'); return }
    const shader = (type: number, code: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, code); gl.compileShader(s); return s }
    const prog = gl.createProgram()!
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT))
    gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { setFallback('WebGL could not start'); return }
    gl.useProgram(prog)
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    const u = (n: string) => gl.getUniformLocation(prog, n)
    let raf = 0, dead = false
    const frame = () => {
      if (dead) return
      raf = requestAnimationFrame(frame)
      if (!im.naturalWidth) return // an MJPEG stream never reports complete, but has dimensions once a frame is decoded
      const { cal, bedW, bedH, gray } = live.current
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im)
      } catch {
        dead = true; setFallback('the browser does not let the page read the camera picture (a camera on another address needs CORS headers)'); return
      }
      const hi = invert3(cal.H)
      gl.viewport(0, 0, cv.width, cv.height)
      gl.uniformMatrix3fv(u('hinv'), false, new Float32Array([hi[0], hi[3], hi[6], hi[1], hi[4], hi[7], hi[2], hi[5], hi[8]])) // column-major
      gl.uniform2f(u('bed'), bedW, bedH)
      gl.uniform2f(u('size'), cal.size[0], cal.size[1])
      gl.uniform2f(u('k'), cal.k1, cal.k2)
      gl.uniform1f(u('gray'), gray ? 1 : 0)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    raf = requestAnimationFrame(frame)
    return () => { dead = true; cancelAnimationFrame(raf) }
  }, [src])

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const cw = Math.max(16, Math.min(2400, Math.round(width * dpr))), ch = Math.max(16, Math.min(2400, Math.round(height * dpr)))
  return (
    <>
      <img ref={img} src={src} alt="" draggable={false} crossOrigin={plain ? undefined : 'anonymous'} onError={() => setFallback('the camera picture could not be loaded for pixel access')}
        style={plain ? undefined : { position: 'absolute', left: 0, top: 0, width: cal.size[0], height: cal.size[1], opacity: 0, pointerEvents: 'none' } /* full size: an SVG or scaled image is rasterised at its displayed size, and that is what WebGL reads */} />
      {!plain && <canvas ref={canvas} width={cw} height={ch} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Corrected camera picture" />}
    </>
  )
}
