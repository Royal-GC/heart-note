'use strict';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('push', (event) => {
  let companion = false, test = false;
  try { const data = event.data?.json(); companion = data?.companion === true; test = data?.test === true; } catch { /* Use the main web inbox. */ }
  event.waitUntil(self.registration.showNotification('心上铃', {
    body: test ? '测试成功，心上铃可以在这里提醒你。' : '对方给你发来了消息',
    icon: '/heart-note/push-icon.png',
    tag: test ? 'heart-note-self-test' : 'heart-note-message',
    renotify: true,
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
