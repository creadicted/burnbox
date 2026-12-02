// Polls the server for its version and reports it to the page.
async function check() {
  try {
    const r = await fetch('/api/version', { cache: 'no-store' })
    if (r.ok) postMessage((await r.json()).version as string)
  } catch {
    // offline or restarting; try again next tick
  }
}
check()
setInterval(check, 30_000)
