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

self.addEventListener('push', (event) => {
  if (!event.data) return
  let wicket
  try {
    wicket = event.data.json()
  } catch {
    return
  }
  if (
    wicket?.type !== 'wicket' ||
    !Number.isSafeInteger(wicket.seq) ||
    wicket.seq < 1 ||
    typeof wicket.title !== 'string' ||
    typeof wicket.body !== 'string'
  )
    return
  event.waitUntil(
    self.registration.showNotification(wicket.title, {
      body: wicket.body,
      icon: '/icon-192.png',
      tag: 'ball-' + wicket.seq,
      timestamp: wicket.timestamp,
      renotify: false,
    })
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const match = windows.find((client) => new URL(client.url).pathname === '/')
      if (match) return match.focus()
      return self.clients.openWindow('/')
    })()
  )
})
