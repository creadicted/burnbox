import { useEffect, useState } from 'react'
import { api, type ConfigResponse } from './api'
import { Settings } from './Settings'
import { Setup } from './Setup'
import { useMachine } from './useMachine'
import { Version } from './Version'
import { Workspace } from './Workspace'

export default function App() {
  const { state, online } = useMachine()
  const [cfg, setCfg] = useState<ConfigResponse | null>(null)
  const [screen, setScreen] = useState<'device' | 'app' | null>(null)

  // Bed size and max power come from the controller once it is connected.
  useEffect(() => { api.config().then(setCfg).catch(() => {}) }, [state.connected, state.settings?.$130, state.settings?.$32])

  if (!cfg) return <div className="center muted">{online ? 'Loading…' : 'Connecting to Burnbox…'}</div>
  if (!cfg.setUp || screen)
    return (
      <>
        {cfg.setUp ? (
          <Settings kind={screen ?? 'app'} cfg={cfg} machine={state} onDone={(c) => { setCfg(c); setScreen(null) }} onCancel={() => setScreen(null)} />
        ) : (
          <Setup cfg={cfg} machine={state} onDone={setCfg} />
        )}
        <footer className="app-version"><Version /></footer>
      </>
    )
  return (
    <>
      {!online && <div className="banner danger">Lost the connection to Burnbox. Retrying…</div>}
      <Workspace cfg={cfg} machine={state} onScreen={setScreen} onCfg={setCfg} />
    </>
  )
}
