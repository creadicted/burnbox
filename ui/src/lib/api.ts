import type { CameraCalibration } from './calibration'
export type Point = { x: number; y: number }
export type Bounds = { minX: number; minY: number; maxX: number; maxY: number; empty: boolean }

export type Zone = { x: number; y: number; w: number; h: number }
export type Op = { power: number; speed: number; passes: number; off?: boolean }
export type Ops = { cut: Op; score: Op; engrave: Op }
export type Preset = {
  name: string
  cut: Op
  score: Op
  engrave: Op
  lineInterval: number
  overscan: number
  airAssist: boolean
  maxS: number
  travelSpeed: number
  category?: string
  color?: string
  grain?: boolean
  dark?: boolean
  note?: string
  /** A seeded typical value that has not been tuned on this laser yet. */
  starting?: boolean
}

export type SpeedUnit = 'mm/min' | 'mm/s' | 'in/min' | 'in/s'
export type Origin = 'front-left' | 'front-right' | 'back-left' | 'back-right'
export type UIPrefs = {
  speedUnit: SpeedUnit
  lengthUnit: 'mm' | 'in'
  gridContrast: 'low' | 'medium' | 'high'
  gridSpace: number
  gridSnap: number
  snapGrid: boolean
  snapObjects: boolean
  clickTolerance: number
  objectSnap: number
  nudgeCtrl: number
  nudgeArrow: number
  nudgeShift: number
  cameraView: 'color' | 'bw'
  cameraRotate: boolean
}

export type CameraConfig = { device?: string; url?: string; width?: number; height?: number; fps?: number; /** The active profile's calibration, derived by the server. */
  calibration?: CameraCalibration | null
  /** Saved calibration profiles and the ID of the one in use. Always send both, the server merges what it gets into the stored config. */
  calibrations?: CalibrationProfile[]
  activeCalibration?: string
}

export type CalibrationProfile = { id: string; name: string; source?: string; saved?: string; calibration: CameraCalibration }

export type Config = {
  listen: string
  serialPort: string
  baud: number
  name?: string
  laserWatts?: number
  autoHome?: boolean
  bedFromController?: boolean
  origin?: Origin
  ui?: Partial<UIPrefs>
  bedWidth: number
  bedHeight: number
  camera: CameraConfig
  frame: { power: number; speed: number }
  airAssistCmd?: 'M7' | 'M8'
  whitespaceSpeed?: number
  frameContinuous?: boolean
  checklist?: { enabled: boolean; items: string[] }
  finish?: { enabled: boolean; x: number; y: number }
  preset: Preset
  presets: Preset[]
  activePreset: string
}

export type ConfigResponse = {
  setUp: boolean
  config: Config
  bedWidth: number
  bedHeight: number
  preset: Preset
  warnings: string[]
}

export type Progress = {
  kind: string
  name: string
  total: number
  sent: number
  acked: number
  running: boolean
  paused: boolean
  error?: string
  startedAt: string
  finishedAt?: string
}

export type MachineState = {
  connected: boolean
  port: string
  status: string
  mpos: [number, number, number]
  wpos: [number, number, number]
  feed: number
  spindle: number
  alarm?: string
  message?: string
  version?: string
  settings?: Record<string, string>
  program?: Progress
  homed: boolean
  firing: boolean
  /** Browsers watching this machine. */
  watchers: number
}

export type Layer = { op: 'cut' | 'engrave'; paths: Point[][] }
export type Raster = { x: number; y: number; width: number; height: number; pixelSize: number; data: string }
export type Design = { name: string; layers: Layer[]; raster?: Raster }

export type GridCell = { power: number; speed: number; passes: number }
/** One grid of squares: cells[row * cols + col], row 0 at the front (fastest), column 0 the lowest power (engrave) or fewest passes (cut). */
/** What changes along a column or row of a custom test: `param` stepping `below` squares down and `above` up from the base block. */
export type AxisSpec = { param: '' | 'power' | 'speed' | 'passes'; step: number; below: number; above: number }
/** A hand-made test: the base block (speed in mm/min) and what changes across (left to right) and down (front to back). */
export type CustomSpec = { mode: 'engrave' | 'cut'; power: number; speed: number; passes: number; cols: AxisSpec; rows: AxisSpec }
export type GridSection = { mode: 'engrave' | 'cut'; colAxis: AxisSpec['param']; rowAxis: AxisSpec['param']; custom?: CustomSpec; customStart?: CustomSpec; cols: number; rows: number; x: number; y: number; powerStep: number; speedRatio: number; cells: GridCell[] }
/** Test grid board of one or two sections (`round`: 1 is the first board of a session, each next one zooms in on a square of the last); squares are `cell` mm with `gap` mm between, `width` x `height` mm with labels. */
export type TestGrid = { mode: 'engrave' | 'cut' | 'both'; round: number; rowX: number; cell: number; gap: number; width: number; height: number; sections: GridSection[]; labels?: Point[][]
  /** How far through the program each square (in burn order) and the labels are finished, 0 to 1 of its lines. */
  progress?: number[]; labelsDone?: number
  /** How the labels are burned: % and mm/min (0: the defaults, 40 % and 3000 mm/min). */
  labelPower?: number; labelSpeed?: number }

/** A drawing stored on the Pi: an SVG file with a name. */
export type Drawing = { id: string; name: string; size: number; created: string; modified: string }

export type Job = {
  name: string
  source: 'design' | 'gcode' | 'testgrid'
  design?: Design
  analysis: {
    cuts: Point[][] | null
    bounds: Bounds
    extent: Bounds
    cutLength: number
    estSeconds: number
    lines: number
  }
  offset: Point
  /** Operations this job is generated with (material plus this job's own changes). Design jobs only. */
  ops?: Ops
  /** Why the job cannot run with the current material. */
  problem?: string
  grid?: TestGrid
}

export type PortInfo = { name: string; usb: boolean; vid?: string; pid?: string; product?: string; serial?: string; likely: boolean }
export type CameraDevice = { path: string; name: string; usb: boolean; internal?: boolean }

async function call<T>(method: string, path: string, body?: unknown, raw = false): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body !== undefined && !raw ? { 'Content-Type': 'application/json' } : undefined,
    body: body === undefined ? undefined : raw ? (body as BodyInit) : JSON.stringify(body),
  })
  const text = await res.text()
  const data = text ? JSON.parse(text) : null
  if (!res.ok) throw new Error(data?.error ?? res.statusText)
  return data as T
}

export const api = {
  config: () => call<ConfigResponse>('GET', '/api/config'),
  job: () => call<Job | null>('GET', '/api/job'),
  clearJob: () => call<null>('DELETE', '/api/job'),
  uploadDesign: (d: Design) => call<Job>('POST', '/api/job/design', d),
  uploadGcode: (name: string, text: string) => call<Job>('POST', `/api/job/gcode?name=${encodeURIComponent(name)}`, text, true),
  setJobOps: (o: Partial<Ops> & { reset?: boolean }) => call<Job>('POST', '/api/job/ops', o),
  setOffset: (p: Point) => call<Job>('POST', '/api/job/offset', p),
  testGridSpec: (mode: TestGrid['mode']) => call<TestGrid>('GET', `/api/testgrid?mode=${mode}`),
  /** Round 1 of a test session. With `next` it goes after the boards already on the bed instead of at `origin`. */
  testGrid: (mode: TestGrid['mode'], origin: Point, next = false, custom?: CustomSpec, label?: { power: number; speed: number }) => call<Job>('POST', '/api/testgrid', { mode, origin, next, custom, label }),
  /** A hand-made test laid out but not loaded, to preview it. */
  customTestGrid: (spec: CustomSpec) => call<TestGrid>('POST', '/api/testgrid/custom', spec),
  /** The next round of a test session, zoomed in on a square of the current test grid and placed beside it. */
  refineTestGrid: (section: number, square: number) => call<Job>('POST', '/api/testgrid/refine', { section, square }),
  drawings: () => call<Drawing[]>('GET', '/api/drawings'),
  drawingUrl: (id: string, download = false) => `/api/drawings/${id}${download ? '?download=1' : ''}`,
  drawingSvg: async (id: string) => {
    const res = await fetch(`/api/drawings/${id}`)
    if (!res.ok) throw new Error('Drawing not found')
    return res.text()
  },
  saveDrawing: (name: string, svg: string) => call<Drawing>('POST', `/api/drawings?name=${encodeURIComponent(name)}`, svg, true),
  updateDrawing: (id: string, svg: string) => call<Drawing>('PUT', `/api/drawings/${id}`, svg, true),
  renameDrawing: (id: string, name: string) => call<Drawing>('PATCH', `/api/drawings/${id}`, { name }),
  deleteDrawing: (id: string) => call<null>('DELETE', `/api/drawings/${id}`),
  presets: () => call<{ presets: Preset[]; active: string }>('GET', '/api/presets'),
  savePreset: (p: Preset) => call<{ presets: Preset[]; active: string }>('POST', '/api/presets', p),
  deletePreset: (name: string) => call<{ presets: Preset[]; active: string }>('DELETE', `/api/presets?name=${encodeURIComponent(name)}`),
  setActivePreset: (name: string) => call<ConfigResponse>('POST', '/api/presets/active', { name }),
  setGrbl: (key: string, value: string) => call<MachineState>('POST', '/api/setup/grbl', { key, value }),
  frame: () => call<MachineState>('POST', '/api/frame'),
  zone: (z: Zone) => call<MachineState>('POST', '/api/zone', z),
  start: () => call<MachineState>('POST', '/api/start'),
  pause: () => call<MachineState>('POST', '/api/pause'),
  resume: () => call<MachineState>('POST', '/api/resume'),
  stop: () => call<MachineState>('POST', '/api/stop'),
  home: () => call<MachineState>('POST', '/api/home'),
  unlock: () => call<MachineState>('POST', '/api/unlock'),
  jog: (j: { dx?: number; dy?: number; x?: number; y?: number; feed?: number; continuous?: boolean }) => call<MachineState>('POST', '/api/jog', j),
  jogCancel: () => call<MachineState>('POST', '/api/jog/cancel'),
  fire: (power: number) => call<MachineState>('POST', '/api/fire', { power }),
  fireOff: () => call<MachineState>('POST', '/api/fire/off'),
  ports: () => call<{ ports: PortInfo[]; cameras: CameraDevice[] }>('GET', '/api/setup/ports'),
  connect: (port: string, baud: number) => call<{ port: string }>('POST', '/api/setup/connect', { port, baud }),
  disconnect: () => call<{ ok: boolean }>('POST', '/api/setup/disconnect'),
  previewCamera: (c: CameraConfig) => call<CameraConfig>('POST', '/api/setup/camera', c),
  saveSetup: (c: Config) => call<ConfigResponse>('POST', '/api/setup', c),
}
