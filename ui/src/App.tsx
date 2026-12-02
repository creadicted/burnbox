import { useEffect, useState } from 'react'
import { api, type ConfigResponse } from './lib/api'
import { Settings } from './features/settings/Settings'
import { Setup } from './features/setup/Setup'
import { useMachine } from './lib/useMachine'
import { Version } from './features/version/Version'
import { Banner } from './components'
import { Workspace } from './features/workspace/Workspace'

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
      {!online && <Banner tone="danger">Lost the connection to Burnbox. Retrying…</Banner>}
      <Workspace cfg={cfg} machine={state} onScreen={setScreen} onCfg={setCfg} />
    </>
  )
}
