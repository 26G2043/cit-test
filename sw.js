// 小テスト勉強帳のサービスワーカー：通知の受け取り＋オフラインで開けるようにする保存（Ver.1.43.0〜）
const C = 'qsb-off-v1';
const CORE = ['/', '/manifest.json?v=3', '/icon-192.png?v=3', '/icon-512.png?v=3', '/apple-touch-icon.png?v=3', '/favicon.png?v=3'];
const WAIT = 3500; // 電波が弱いとき、これより遅ければ保存しておいたページを出す

const put = (c, key, res) => { if (res && (res.ok || res.type === 'opaque')) return c.put(key, res.clone()).catch(() => {}); };

self.addEventListener('install', e => {
  e.waitUntil(caches.open(C).then(c => Promise.all(CORE.map(u =>
    fetch(u, { cache: 'no-store' }).then(r => { if (r.ok && !r.redirected) return c.put(u, r); }).catch(() => {})
  ))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('qsb-off-') && k !== C).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));

// ページから「これも保存しておいて」（yomi.json の今の版、過去問PDF）
self.addEventListener('message', e => {
  const list = e.data && Array.isArray(e.data.precache) ? e.data.precache : null;
  if (!list) return;
  e.waitUntil(caches.open(C).then(async c => {
    const want = list.filter(u => typeof u === 'string' && u.startsWith('/') && !u.startsWith('/api/')).slice(0, 30);
    const keys = await c.keys();
    // 古い版の yomi.json を消す
    for (const k of keys) { const u = new URL(k.url); if (u.pathname === '/yomi.json' && !want.includes(u.pathname + u.search)) await c.delete(k); }
    for (const u of want) { if (await c.match(u)) continue; try { const r = await fetch(u); if (r.ok) await c.put(u, r); } catch (x) {} }
  }));
});

async function page(e, u) {
  const c = await caches.open(C);
  const root = u.pathname === '/' || u.pathname === '/index.html';
  const net = fetch(e.request).then(res => { if (root && res.ok && !res.redirected) put(c, '/', res); return res; });
  e.waitUntil(net.catch(() => {}));
  if (!root) return net.catch(async () => (await c.match('/')) || Response.error());
  const cached = await c.match('/');
  // 更新のときの読み込み（?u=）は待つ（古いページを出すと更新をくり返すため）
  if (!cached || u.searchParams.has('u')) return net.catch(() => cached || Response.error());
  return new Promise(ok => {
    let done = false;
    const fin = r => { if (!done) { done = true; clearTimeout(t); ok(r); } };
    const t = setTimeout(() => fin(cached), WAIT);
    net.then(res => fin(res.ok ? res : cached), () => fin(cached));
  });
}
async function staleWhile(e) {
  const c = await caches.open(C), hit = await c.match(e.request);
  const net = fetch(e.request).then(res => { put(c, e.request, res); return res; }).catch(() => hit || Response.error());
  if (hit) { e.waitUntil(net); return hit; }
  return net;
}
async function cacheFirst(e) {
  const c = await caches.open(C), hit = await c.match(e.request);
  if (hit) return hit;
  const res = await fetch(e.request); put(c, e.request, res); return res;
}
async function netFirst(e) {
  const c = await caches.open(C);
  try { const res = await fetch(e.request); put(c, e.request, res); return res; }
  catch (x) { return (await c.match(e.request)) || Response.error(); }
}

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin === self.location.origin) {
    if (u.pathname.startsWith('/api/') || u.pathname === '/sw.js') return;
    if (r.mode === 'navigate') return e.respondWith(page(e, u));
    if (u.searchParams.has('chk')) return; // 新しい版の確認はそのまま通す
    if (u.pathname === '/yomi.json') return e.respondWith(cacheFirst(e));
    if (u.pathname.startsWith('/past/')) return e.respondWith(netFirst(e));
    if (/\.(png|jpg|webp|ico|json)$/.test(u.pathname)) return e.respondWith(staleWhile(e));
    return;
  }
  // 文字（Noto Sans JP）と勉強資料PDFを作るライブラリ
  if (/^(fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com)$/.test(u.hostname)) e.respondWith(staleWhile(e));
});

// ここから下は通知（Ver.1.29.0〜、変更なし）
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
