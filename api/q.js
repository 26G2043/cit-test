const { put, list, get, del } = require('@vercel/blob');
const CLIENT_ID = '359217256318-vst09htah5tc6i1mmpo7j5rppc6nnouv.apps.googleusercontent.com';
const ADMIN = 'yutokudo0916@gmail.com';
const s = (v, n) => String(v == null ? '' : v).slice(0, n);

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

function clean(b) {
  const t = (b && b.test) || {}, qs = Array.isArray(t.questions) ? t.questions.slice(0, 300) : [];
  if (!qs.length) return null;
  const questions = qs.map(q => {
    const o = { type: s(q.type, 10), q: s(q.q, 2000), exp: s(q.exp, 2000) };
    if (Array.isArray(q.options)) o.options = q.options.slice(0, 8).map(x => s(x, 500));
    if (q.answer != null) o.answer = Number(q.answer) || 0;
    for (const k of ['model', 'major', 'minor', 'concl', 'kw1', 'kw2', 'kw3']) if (q[k] != null) o[k] = s(q[k], 2000);
    if (q.id) o.id = s(q.id, 40);
    return o;
  });
  const sb = (b && b.subject) || {};
  return {
    subject: { name: s(sb.name, 100), teacher: s(sb.teacher, 60) },
    test: { title: s(t.title, 200), group: s(t.group, 200), note: s(t.note, 500), questions },
    nick: s(b && b.nick, 40),
    uid: /^U[A-Z0-9]{8}$/.test(String(b && b.uid || '')) ? String(b.uid) : '',
    showNick: !!(b && b.showNick === true)
  };
}

module.exports = async (req, res) => {
  if (req.method === 'GET' && req.query && req.query.check === '1') return res.status((await isAdmin(req)) ? 200 : 401).json({});
  res.setHeader('Cache-Control', 'no-store');
  try {
    const qq = req.query || {};
    const tsOf = p => Number(String(p).replace(/^\w+\//, '').split('-')[0]) || 0;
    if (req.method === 'GET' && qq.count === '1') {
      const [a, r] = await Promise.all([list({ prefix: 'sub/', limit: 1000 }), list({ prefix: 'rep/', limit: 1000 })]);
      return res.status(200).json({ ts: a.blobs.concat(r.blobs).map(b => tsOf(b.pathname)) });
    }
    if (req.method === 'GET' && qq.pub === 'list') {
      const { blobs } = await list({ prefix: 'pub/', limit: 300 });
      const items = [];
      for (const bl of blobs) {
        const g = await get(bl.pathname, { access: 'private' });
        if (g && g.statusCode === 200) { try { const x = JSON.parse(await new Response(g.stream).text()); const a = x.showNick === true ? { nick: x.nick || '' } : (x.showNick === false ? { nick: '' } : null); delete x.nick; delete x.uid; delete x.showNick; if (a) x.author = a; items.push(x); } catch (e) {} }
      }
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
      return res.status(200).json({ items });
    }
    if (req.method === 'GET' && qq.hidden === 'list') {
      let ids = [];
      try { const g = await get('cfg/hidden.json', { access: 'private' }); if (g && g.statusCode === 200) ids = JSON.parse(await new Response(g.stream).text()).ids || []; } catch (e) {}
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=15');
      return res.status(200).json({ ids });
    }
    if (req.method === 'POST' && qq.rep === '1') {
      let b = req.body;
      if (typeof b === 'string') { if (b.length > 20000) return res.status(413).json({ error: 'too large' }); b = JSON.parse(b || '{}'); }
      b = b || {};
      const r = { subject: s(b.subject, 100), testId: s(b.testId, 80), test: s(b.test, 200), qid: s(b.qid, 80), q: s(b.q, 300), ans: s(b.ans, 300), why: s(b.why, 40), comment: s(b.comment, 1000), nick: s(b.nick, 40), uid: /^U[A-Z0-9]{8}$/.test(String(b.uid || '')) ? String(b.uid) : '' };
      if (!r.q || (!r.why && !r.comment)) return res.status(400).json({ error: 'empty' });
      const id = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      await put('rep/' + id + '.json', JSON.stringify({ ...r, id, at: Date.now() }), { access: 'private', contentType: 'application/json', addRandomSuffix: false });
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'POST' && !qq.pub && !qq.hide && !qq.push) {
      let b = req.body;
      if (typeof b === 'string') { if (b.length > 400000) return res.status(413).json({ error: 'too large' }); b = JSON.parse(b || '{}'); }
      const c = clean(b);
      if (!c) return res.status(400).json({ error: 'no questions' });
      const id = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      const body = JSON.stringify({ ...c, id, at: Date.now() });
      if (body.length > 400000) return res.status(413).json({ error: 'too large' });
      await put('sub/' + id + '.json', body, { access: 'private', contentType: 'application/json', addRandomSuffix: false });
      return res.status(200).json({ ok: true });
    }
    if (!(await isAdmin(req))) return res.status(401).json({ error: 'unauthorized' });
    if (qq.push === '1') {
      let b = req.body;
      if (typeof b === 'string') b = JSON.parse(b || '{}');
      const ep = String((b && b.endpoint) || '');
      if (!/^https:\/\/[^\s]{10,800}$/.test(ep)) return res.status(400).json({ error: 'bad endpoint' });
      const g = await get('push/subs.json', { access: 'private' }).catch(() => null);
      let subs = [];
      if (g && g.statusCode === 200) { try { subs = JSON.parse(await new Response(g.stream).text()); } catch (e) {} }
      subs = subs.filter(x => x.endpoint !== ep);
      if (req.method === 'POST') {
        const k = (b && b.keys) || {};
        if (!k.p256dh || !k.auth) return res.status(400).json({ error: 'bad keys' });
        subs.push({ endpoint: ep, keys: { p256dh: s(k.p256dh, 200), auth: s(k.auth, 100) } });
        subs = subs.slice(-10);
      } else if (req.method !== 'DELETE') return res.status(405).json({ error: 'method' });
      await put('push/subs.json', JSON.stringify(subs), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true });
      return res.status(200).json({ ok: true, n: subs.length });
    }
    if (qq.rep === 'list' && req.method === 'GET') {
      const { blobs } = await list({ prefix: 'rep/', limit: 500 });
      const items = [];
      for (const bl of blobs) {
        const g = await get(bl.pathname, { access: 'private' });
        if (g && g.statusCode === 200) { try { items.push(JSON.parse(await new Response(g.stream).text())); } catch (e) {} }
      }
      items.sort((a, b) => (b.at || 0) - (a.at || 0));
      return res.status(200).json({ items });
    }
    if (qq.rep && req.method === 'DELETE') {
      const id = String(qq.rep);
      if (!/^[0-9]+-[0-9a-z]+$/.test(id)) return res.status(400).json({ error: 'bad id' });
      await del('rep/' + id + '.json');
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'POST' && qq.hide === '1') {
      let b = req.body;
      if (typeof b === 'string') b = JSON.parse(b || '{}');
      const ids = [...new Set((Array.isArray(b && b.ids) ? b.ids : []).map(x => String(x)).filter(x => /^[\w-]{1,60}$/.test(x)))].slice(0, 1000);
      await put('cfg/hidden.json', JSON.stringify({ ids, at: Date.now() }), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true });
      return res.status(200).json({ ok: true, ids });
    }
    if (qq.pub && /^[0-9]+-[0-9a-z]+$/.test(String(qq.pub))) {
      const id = String(qq.pub);
      if (req.method === 'POST') {
        const g = await get('sub/' + id + '.json', { access: 'private' });
        if (!g || g.statusCode !== 200) return res.status(404).json({ error: 'not found' });
        const x = JSON.parse(await new Response(g.stream).text());
        await put('pub/' + id + '.json', JSON.stringify({ ...x, pubAt: Date.now() }), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true });
        return res.status(200).json({ ok: true });
      }
      if (req.method === 'DELETE') { await del('pub/' + id + '.json'); return res.status(200).json({ ok: true }); }
    }
    if (req.method === 'GET') {
      const pubs = new Set((await list({ prefix: 'pub/', limit: 1000 })).blobs.map(b => b.pathname.slice(4, -5)));
      const { blobs } = await list({ prefix: 'sub/', limit: 200 });
      const items = [];
      for (const bl of blobs) {
        const g = await get(bl.pathname, { access: 'private' });
        if (g && g.statusCode === 200) { try { const x = JSON.parse(await new Response(g.stream).text()); x.pub = pubs.has(x.id); items.push(x); } catch (e) {} }
      }
      items.sort((a, b) => (b.at || 0) - (a.at || 0));
      return res.status(200).json({ items });
    }
    if (req.method === 'DELETE') {
      const id = String((req.query && req.query.id) || '');
      if (!/^[0-9]+-[0-9a-z]+$/.test(id)) return res.status(400).json({ error: 'bad id' });
      await del('sub/' + id + '.json');
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'method' });
  } catch (e) {
    return res.status(500).json({ error: 'server' });
  }
};
