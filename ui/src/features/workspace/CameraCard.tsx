import { useRef, useState } from 'react'
import type { ConfigResponse } from '../../lib/api'
import { prefsOf } from '../../lib/prefs'
import { Button, Card, IconButton, IconPlayerPause, IconPlayerPlay } from '../../components'

export function CameraCard({ cfg }: { cfg: ConfigResponse }) {
  const cam = cfg.config.camera ?? {}
  const [failed, setFailed] = useState(false)
  const [n, setN] = useState(0)
  const [frozen, setFrozen] = useState<string | null>(null) // paused: last frame as a still image
  const [paused, setPaused] = useState(false)
  const img = useRef<HTMLImageElement>(null)
  const [dims, setDims] = useState({ w: 4, h: 3 })
  const prefs = prefsOf(cfg.config)
  if (!cam.device && !cam.url) return null
  const src = cam.device ? `/api/camera/stream?n=${n}` : cam.url!

  const pause = () => {
    // Keep the last frame on screen; dropping the <img> closes the stream.
    try {
      const el = img.current!
      const c = document.createElement('canvas')
      c.width = el.naturalWidth
      c.height = el.naturalHeight
      c.getContext('2d')!.drawImage(el, 0, 0)
      setFrozen(c.toDataURL('image/jpeg', 0.9))
    } catch {
      setFrozen(null) // cross-origin network camera: can't copy the frame
    }
    setPaused(true)
  }
  const play = () => { setPaused(false); setFrozen(null); setFailed(false); setN(n + 1) }

  return (
    <Card className="camera">
      {failed ? (
        <Button variant="ghost" size="sm" onClick={play}>Camera unavailable, retry</Button>
      ) : (
        <div className={`cam-wrap ${prefs.cameraView === 'bw' ? 'bw' : ''} ${prefs.cameraRotate ? 'rot' : ''}`}
          style={prefs.cameraRotate ? { aspectRatio: `${dims.h} / ${dims.w}`, ['--rot-w' as string]: `${(100 * dims.w) / dims.h}%` } : undefined}>
          {paused ? (
            frozen ? <img src={frozen} alt="paused camera frame" /> : <div className="cam-paused">Camera paused</div>
          ) : (
            <img ref={img} src={src} alt="laser camera" onError={() => setFailed(true)}
              onLoad={(e) => setDims({ w: e.currentTarget.naturalWidth || 4, h: e.currentTarget.naturalHeight || 3 })} />
          )}
          {paused && <span className="cam-badge" aria-label="paused"><IconPlayerPause size={16} /></span>}
          <IconButton variant="overlay" className="cam-btn" label={paused ? 'Resume camera' : 'Pause camera'} onClick={paused ? play : pause}
            icon={paused ? <IconPlayerPlay size={17} /> : <IconPlayerPause size={17} />} />
        </div>
      )}
    </Card>
  )
}
