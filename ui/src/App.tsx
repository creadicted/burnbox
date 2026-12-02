import { useEffect, useState } from 'react'
import { api, type ConfigResponse } from './lib/api'
import { useMachine } from './lib/useMachine'
import { Banner } from './components'
import { Workspace } from './features/workspace/Workspace'

export default function App() {
  const { state, online } = useMachine()
  const [cfg, setCfg] = useState<ConfigResponse | null>(null)

  // Bed size and max power come from the controller once it is connected.
  useEffect(() => { api.config().then(setCfg).catch(() => {}) }, [state.connected, state.settings?.$130, state.settings?.$32])

  if (!cfg) return <div className="center muted">{online ? 'Loading…' : 'Connecting to Burnbox…'}</div>
  return (
    <>
      {!online && <Banner tone="danger">Lost the connection to Burnbox. Retrying…</Banner>}
      <Workspace cfg={cfg} machine={state} onCfg={setCfg} />
    </>
  )
}
