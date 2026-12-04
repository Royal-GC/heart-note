'use strict';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('push', (event) => {
  let companion = false;
  try { companion = event.data?.json().companion === true; } catch { /* Use the main web inbox. */ }
  event.waitUntil(self.registration.showNotification('心上铃', {
    body: '你收到一条新消息',
    icon: '/heart-note/push-icon.png',
    tag: 'heart-note-message',
    data: { path: companion ? '/heart-note/notifications.html' : '/heart-note/' }
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const path = event.notification.data?.path === '/heart-note/notifications.html' ? '/heart-note/notifications.html' : '/heart-note/';
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const start = windows.find((client) => new URL(client.url).pathname === path);
    if (start) await start.focus();
    else await self.clients.openWindow(path);
  })());
});
