import { useEffect, useState } from 'react'
import { api, type ConfigResponse } from './api'
import { Setup } from './Setup'
import { useMachine } from './useMachine'
import { Workspace } from './Workspace'

function Version() {
  const [latest, setLatest] = useState(__APP_VERSION__)
  // A worker polls the server so a redeploy is noticed without a manual reload.
  useEffect(() => {
    const w = new Worker(new URL('./versionWorker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<string>) => setLatest(e.data)
    return () => w.terminate()
  }, [])
  const stale = latest !== __APP_VERSION__
  return (
    <footer className="app-version muted small">
      Burnbox v{__APP_VERSION__}
      {stale && <span className="warn"> · v{latest} available</span>}{' '}
      <button className={stale ? 'small primary' : 'ghost small'} onClick={() => location.reload()}>
        {stale ? 'Reload' : '⟳ Refresh'}
      </button>
    </footer>
  )
}

export default function App() {
  const { state, online } = useMachine()
  const [cfg, setCfg] = useState<ConfigResponse | null>(null)
  const [setup, setSetup] = useState(false)

  // Bed size and max power come from the controller once it is connected.
  useEffect(() => { api.config().then(setCfg).catch(() => {}) }, [state.connected, state.settings?.$130, state.settings?.$32])

  if (!cfg) return <div className="center muted">{online ? 'Loading…' : 'Connecting to Burnbox…'}</div>
  if (!cfg.setUp || setup)
    return (
      <>
        <Setup cfg={cfg} machine={state} onDone={(c) => { setCfg(c); setSetup(false) }} onCancel={cfg.setUp ? () => setSetup(false) : undefined} />
        <Version />
      </>
    )
  return (
    <>
      {!online && <div className="banner danger">Lost the connection to Burnbox. Retrying…</div>}
      <Workspace cfg={cfg} machine={state} onSettings={() => setSetup(true)} onCfg={setCfg} />
      <Version />
    </>
  )
}
