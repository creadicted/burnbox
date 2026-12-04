import { useEffect, useState } from 'react'
import { api, type CameraDevice, type Config } from '../../lib/api'
import type { DraftProps } from '../../lib/draft'
import { Badge, Button, Columns, Field, IconRefresh, Input, PickItem, PickList, Stack } from '../../components'
import { withSource } from '../../lib/calibration'
import { useFresh } from './useFresh'
import './setup.css'

export function CameraStep({ draft, setDraft, onCalibrate }: DraftProps & { onCalibrate?: () => void }) {
  const [cams, setCams] = useState<CameraDevice[] | null>(null)
  const [stamp, setStamp] = useState(0)
  const [failed, setFailed] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [showInternal, setShowInternal] = useState(false)
  const { fresh, note, mark } = useFresh()
  const refresh = () => {
    setScanning(true)
    return api.ports().then((r) => { setCams(r.cameras); mark(r.cameras.map((c) => c.path)) }).catch(() => {}).finally(() => setScanning(false))
  }
  useEffect(() => { refresh() }, [])
  const cam = draft.camera ?? {}
  const hiddenCount = cams?.filter((c) => c.internal).length ?? 0
  const visible = showInternal ? cams : cams?.filter((c) => !c.internal)
  const pick = async (c: Config['camera']) => {
    setDraft({ ...draft, camera: c })
    setFailed(false)
    await api.previewCamera(c)
    setStamp(Date.now())
  }
  return (
    <Columns gap={24} align="start">
      <Stack>
        <p className="hint">
          Pick the camera that watches the bed. A USB camera (the R2's built-in one, if it shows up over USB, or a webcam)
          is streamed by this box. You can also paste the URL of any network camera.
        </p>
        <div className="row">
          <h3>Cameras</h3>
          <span className="grow" />
          {note && <span className={fresh.size ? 'ok small' : 'muted small'}>{note}</span>}
          <Button size="sm" icon={<IconRefresh size={15} />} disabled={scanning} onClick={refresh}>{scanning ? 'Scanning…' : 'Refresh'}</Button>
        </div>
        <PickList>
          {visible?.map((c) => (
            <PickItem key={c.path} selected={cam.device === c.path} fresh={fresh.has(c.path)}>
              <div className="grow">
                <b>{c.name || c.path}</b>
                {fresh.has(c.path) && <Badge tone="new">new</Badge>}
                {c.usb && <Badge>USB</Badge>}
                {c.internal && <Badge>built-in</Badge>}
                <div className="muted small">{c.path}</div>
              </div>
              <Button size="sm" onClick={() => pick(withSource(cam, { device: c.path, url: '' }))}>Use</Button>
            </PickItem>
          ))}
          {visible?.length === 0 && <PickItem className="muted">No camera found. Check the cable, then Refresh.</PickItem>}
          <PickItem selected={!cam.device && !cam.url}>
            <div className="grow"><b>No camera</b></div>
            <Button size="sm" variant="ghost" onClick={() => pick({})}>Use</Button>
          </PickItem>
        </PickList>
        {hiddenCount > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setShowInternal(!showInternal)}>
            {showInternal ? 'Hide' : 'Show'} {hiddenCount} built-in video device{hiddenCount === 1 ? '' : 's'}
          </Button>
        )}
        {(cam.device || cam.url) && (
          <div className="row">
            <Button size="sm" disabled={!onCalibrate} onClick={onCalibrate}>{cam.calibrations?.length ? 'Calibration profiles…' : 'Calibrate camera…'}</Button>
            <span className="small muted">
              {!onCalibrate ? 'Save the camera first.' : cam.calibration ? `In use: ${cam.calibrations?.find((p) => p.id === cam.activeCalibration)?.name ?? 'calibration'}, error ${cam.calibration.rms.toFixed(2)} mm.` : cam.calibrations?.length ? `${cam.calibrations.length} saved, none in use.` : 'Straightens the picture onto the bed using the calibration mat.'}
            </span>
          </div>
        )}
        <Field label="Or a camera URL">
          <Input
            placeholder="http://camera.local/stream.mjpg"
            value={cam.url ?? ''}
            onChange={(e) => setDraft({ ...draft, camera: withSource(cam, { device: '', url: e.target.value }) })}
          />
        </Field>
      </Stack>
      <div className="cam-preview">
        <h3>Preview</h3>
        {!(cam.device || cam.url) ? (
          <p className="muted">Pick a camera to see its picture here.</p>
        ) : failed ? (
          <p className="error">No picture. Check the device or URL (and that ffmpeg is installed for USB cameras).</p>
        ) : (
          <img key={stamp} src={cam.device ? `/api/camera/stream?t=${stamp}` : cam.url} onError={() => setFailed(true)} alt="camera preview" />
        )}
      </div>
    </Columns>
  )
}
