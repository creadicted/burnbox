import { api } from './api'

/**
 * Reconnects to the laser. The saved port is used when it still exists; USB serial names move
 * (ttyACM0 becomes ttyACM1 after a replug), so otherwise the one port that looks like a laser
 * (or the only one) is used. Returns the port connected to and whether it differs from the saved one.
 */
export async function reconnectLaser(saved: string, baud: number): Promise<{ port: string; moved: boolean }> {
  let port = saved
  try {
    const { ports } = await api.ports()
    if (!ports.some((p) => p.name === saved)) {
      const likely = ports.filter((p) => p.likely)
      const pick = likely.length === 1 ? likely[0] : ports.length === 1 ? ports[0] : null
      if (!pick) throw new Error(ports.length ? `The saved port ${saved} is gone. Pick the laser in the Machine screen.` : `The saved port ${saved} is gone and no laser is plugged in.`)
      port = pick.name
    }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('The saved port')) throw e
    // listing failed: just try the saved port
  }
  await api.connect(port, baud)
  return { port, moved: port !== saved }
}
