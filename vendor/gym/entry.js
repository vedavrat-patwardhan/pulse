// Pulse modifications to openGym, 2026-12-26. AGPL-3.0-or-later.
// No account document, media store or React tree is opened until Pulse verifies the owner.
function scope(name, owner) {
  const storage = window[name]
  const prefix = 'pulse-gym:' + owner + ':'
  const keys = () => Object.keys(storage).filter(k => k.startsWith(prefix))
  Object.defineProperty(window, name, { value: {
    get length() { return keys().length },
    key(i) { return keys()[i]?.slice(prefix.length) ?? null },
    clear() { keys().forEach(k => storage.removeItem(k)) },
    getItem(k) { return storage.getItem(prefix + k) },
    setItem(k, v) { storage.setItem(prefix + k, v) },
    removeItem(k) { storage.removeItem(prefix + k) },
  } })
}

async function identify() {
  const r = await fetch('/api/gym/me', { cache: 'no-store' })
  if (r.status === 401 || r.status === 403) {
    location.replace('/train')
    return null
  }
  if (!r.ok) throw new Error('Gym unavailable')
  return (await r.json()).user.id
}

async function start() {
  const owner = await identify()
  if (!owner) return
  window.gymOwner = owner
  scope('localStorage', owner)
  scope('sessionStorage', owner)
  async function checkSession() {
    if (document.hidden) return
    try {
      const id = await identify()
      if (id !== owner) location.replace('/train')
      else document.body.style.visibility = ''
    } catch { /* stay in the running session while offline */
      document.body.style.visibility = ''
    }
  }
  addEventListener('pagehide', () => { document.body.style.visibility = 'hidden' })
  addEventListener('pageshow', e => { if (e.persisted) checkSession() })
  document.addEventListener('visibilitychange', checkSession)
  await import('./main.jsx')
}
start().catch(() => {
  document.body.innerHTML = '<p style="padding:24px;color:white">Gym could not open. Check your connection and browser storage. <a style="color:#bef264" href="/train">Return to Pulse</a></p>'
})
