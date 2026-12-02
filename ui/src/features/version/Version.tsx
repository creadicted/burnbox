import { useEffect, useState } from 'react'
import { Button, IconRefresh } from '../../components'
import './version.css'

export function Version() {
  const [latest, setLatest] = useState(__APP_VERSION__)
  // A worker polls the server so a redeploy is noticed without a manual reload.
  useEffect(() => {
    const w = new Worker(new URL('./versionWorker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<string>) => setLatest(e.data)
    return () => w.terminate()
  }, [])
  const stale = latest !== __APP_VERSION__
  return (
    <span className="app-version muted small">
      Burnbox v{__APP_VERSION__}
      {stale && <span className="warn"> · v{latest} available</span>}{' '}
      <Button size="sm" variant={stale ? 'primary' : 'ghost'} icon={stale ? undefined : <IconRefresh size={15} />} onClick={() => location.reload()}>
        {stale ? 'Reload' : 'Refresh'}
      </Button>
    </span>
  )
}
