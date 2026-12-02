import { useEffect, useState } from 'react'
import type { MachineState } from './api'

const initial: MachineState = {
  connected: false,
  port: '',
  status: 'Disconnected',
  homed: false, firing: false, watchers: 0,
  mpos: [0, 0, 0],
  wpos: [0, 0, 0],
  feed: 0,
  spindle: 0,
}

// Live machine state over server-sent events. EventSource reconnects by itself.
export function useMachine(): { state: MachineState; online: boolean } {
  const [state, setState] = useState<MachineState>(initial)
  const [online, setOnline] = useState(false)
  useEffect(() => {
    const es = new EventSource('/api/events')
    es.onmessage = (e) => {
      setState(JSON.parse(e.data))
      setOnline(true)
    }
    es.onerror = () => setOnline(false)
    return () => es.close()
  }, [])
  return { state, online }
}
