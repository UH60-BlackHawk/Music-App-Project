// Aux's service worker: notifications only. It shows a notification when one arrives and opens the chat when
// it's tapped. It deliberately has no fetch handler and caches nothing, so every app start loads the latest
// version (see CLAUDE.md, Hosting). Registered by src/services/push.ts.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  let msg = {}
  try { msg = event.data ? event.data.json() : {} } catch { msg = { title: 'Aux', body: event.data ? event.data.text() : '' } }
  event.waitUntil(self.registration.showNotification(msg.title || 'Aux', {
    body: msg.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: msg.tag,
    renotify: !!msg.tag,
    data: { url: msg.url || '/' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const client = open.find((c) => new URL(c.url).origin === self.location.origin)
    if (client) {
      await client.focus()
      // The app uses hash routes (#/messages/…), so a navigate keeps the session and just changes the screen.
      if ('navigate' in client) await client.navigate(url).catch(() => client.postMessage({ type: 'open', url }))
      return
    }
    await self.clients.openWindow(url)
  })())
})
