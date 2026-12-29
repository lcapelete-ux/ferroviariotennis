// Recebe os avisos do clube com o app fechado. De propósito NÃO tem 'fetch' nem
// cache: assim ele nunca consegue segurar uma versão antiga do app.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data.json(); } catch { /* mostra o texto padrão */ }
  event.waitUntil(self.registration.showNotification(data.title || 'Tennis FFC', {
    body: data.body || 'Tem novidade nas quadras. Toque para ver.',
    icon: './icon-192.png',
    badge: './badge-96.png',
    tag: data.tag,
    lang: 'pt-BR',
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
    const open = windows.find(w => w.url.startsWith(self.registration.scope));
    return open ? open.focus() : self.clients.openWindow(self.registration.scope);
  }));
});
