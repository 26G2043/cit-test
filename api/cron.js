const { put, list, get } = require('@vercel/blob');
const webpush = require('web-push');
const CLIENT_ID = '359217256318-vst09htah5tc6i1mmpo7j5rppc6nnouv.apps.googleusercontent.com';
const ADMIN = 'yutokudo0916@gmail.com';
const PUB = 'BB6TqglCvHsYB3WbDgU7XmdekzHAhSXKtXSbLr8-9KC0sh2QO5lR3fZXJ6CFlL770tY2TaWYb-WWPclENJYTExU';

async function isAdmin(req) {
  const h = req.headers.authorization || '';
  const ck = (req.headers.cookie || '').split(/;\s*/).find(x => x.startsWith('adm='));
  const t = h.startsWith('Bearer ') ? h.slice(7) : (ck ? decodeURIComponent(ck.slice(4)) : '');
  if (!t) return false;
  const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(t));
  if (!r.ok) return false;
  const j = await r.json();
  return j.aud === CLIENT_ID && j.email === ADMIN && String(j.email_verified) === 'true' &&
    (j.iss === 'accounts.google.com' || j.iss === 'https://accounts.google.com') && Number(j.exp) * 1000 > Date.now();
}
async function readJson(p) {
  const g = await get(p, { access: 'private' }).catch(() => null);
  if (!g || g.statusCode !== 200) return null;
  try { return JSON.parse(await new Response(g.stream).text()); } catch (e) { return null; }
}
const save = (p, v) => put(p, JSON.stringify(v), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true });

async function sendAll(payload) {
  const subs = (await readJson('push/subs.json')) || [];
  if (!subs.length) return { sent: 0, subs: 0 };
  webpush.setVapidDetails('mailto:' + ADMIN, PUB, process.env.VAPID_PRIVATE_KEY);
  const keep = []; let sent = 0;
  for (const sb of subs) {
    try { await webpush.sendNotification(sb, JSON.stringify(payload), { TTL: 43200, urgency: 'normal' }); sent++; keep.push(sb); }
    catch (e) { if (e.statusCode !== 404 && e.statusCode !== 410) keep.push(sb); }
  }
  if (keep.length !== subs.length) await save('push/subs.json', keep);
  return { sent, subs: keep.length };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const q = req.query || {};
    if (q.test === '1') {
      if (req.method !== 'POST' || !(await isAdmin(req))) return res.status(401).json({ error: 'unauthorized' });
      const r = await sendAll({ title: '小テスト勉強帳', body: 'テスト通知です。毎日20時ごろ、届いた問題・報告の件数をお知らせします。', url: '/#admin' });
      return res.status(200).json(r);
    }
    const sec = process.env.CRON_SECRET;
    if (!sec || req.headers.authorization !== 'Bearer ' + sec) return res.status(401).json({ error: 'unauthorized' });
    const now = Date.now();
    const last = ((await readJson('push/last.json')) || {}).ts || now - 86400000;
    const cnt = async p => (await list({ prefix: p, limit: 1000 })).blobs.map(b => Number(b.pathname.slice(p.length).split('-')[0]) || 0).filter(t => t > last && t <= now).length;
    const n = await cnt('sub/'), m = await cnt('rep/');
    let r = { sent: 0 };
    if (n + m > 0) {
      const parts = []; if (n) parts.push('新しい問題' + n + '件'); if (m) parts.push('問題の報告' + m + '件');
      r = await sendAll({ title: '小テスト勉強帳', body: parts.join('・') + 'が届いています', n: n + m, url: '/#admin' });
    }
    await save('push/last.json', { ts: now });
    return res.status(200).json({ n, m, ...r });
  } catch (e) {
    return res.status(500).json({ error: 'server' });
  }
};
