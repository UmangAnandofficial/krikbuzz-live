self.addEventListener('install', (e) =>
  e.waitUntil(
    caches
      .open(version)
      .then((c) => c.addAll(files))
      .then(() => self.skipWaiting())
  )
)
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith('krik-') && k !== version).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  )
)
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || !files.includes(u.pathname)) return
  e.respondWith(
    caches.open(version).then(async (c) => {
      const cached = await c.match(u.pathname)
      if (u.pathname !== '/') return cached || fetch(e.request)
      try {
        const r = await fetch(e.request)
        if (r.ok) return r
      } catch {}
      return cached || Response.error()
    })
  )
})
