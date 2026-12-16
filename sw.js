// 小テスト勉強帳：通知だけを受け取るサービスワーカー（ページの読み込みには関わらない）
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  const jobs = [self.registration.showNotification(d.title || '小テスト勉強帳', {
    body: d.body || '新しいお知らせがあります', icon: '/icon-192.png?v=3', badge: '/icon-192.png?v=3',
    tag: 'adm-daily', data: { url: d.url || '/#admin' }
  })];
  if (d.n && self.navigator && self.navigator.setAppBadge) jobs.push(self.navigator.setAppBadge(d.n).catch(() => {}));
  e.waitUntil(Promise.all(jobs));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const u = new URL((e.notification.data && e.notification.data.url) || '/#admin', self.location.origin);
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if ('focus' in w) { w.postMessage({ go: u.hash || '#admin' }); return w.focus(); }
    return self.clients.openWindow(u.href);
  }));
});
