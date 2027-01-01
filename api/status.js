const chunk = (a, n) => a.length ? [a.slice(0, n), ...chunk(a.slice(n), n)] : [];
const json = async (url, opt) => {
  const r = await fetch(url, opt);
  if (!r.ok) throw new Error(url.split('?')[0] + ' ' + r.status);
  return r.json();
};
const token = async (url, id, secret) => (await json(url, {
  method: 'POST',
  body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret })
})).access_token;

async function kick(users, out) {
  const t = await token('https://id.kick.com/oauth/token', process.env.KICK_CLIENT_ID, process.env.KICK_CLIENT_SECRET);
  const get = async list => {
    const q = list.map(u => 'slug=' + encodeURIComponent(u)).join('&');
    const { data } = await json('https://api.kick.com/public/v1/channels?' + q, { headers: { Authorization: 'Bearer ' + t } });
    for (const c of data) out['kick:' + c.slug.toLowerCase()] = { live: !!c.stream?.is_live, viewers: c.stream?.viewer_count || 0, title: c.stream_title || '' };
  };
  for (const list of chunk(users, 50)) {
    try { await get(list); } catch { await Promise.allSettled(list.map(u => get([u]))); }
  }
}

async function twitch(users, out) {
  const id = process.env.TWITCH_CLIENT_ID;
  const t = await token('https://id.twitch.tv/oauth2/token', id, process.env.TWITCH_CLIENT_SECRET);
  for (const list of chunk(users, 100)) {
    const q = list.map(u => 'user_login=' + encodeURIComponent(u)).join('&');
    const { data } = await json('https://api.twitch.tv/helix/streams?first=100&' + q, { headers: { Authorization: 'Bearer ' + t, 'Client-Id': id } });
    for (const u of list) out['twitch:' + u] = { live: false };
    for (const s of data) out['twitch:' + s.user_login] = { live: true, viewers: s.viewer_count, title: s.title };
  }
}

module.exports = async (req, res) => {
  const users = p => [...new Set(String(req.query[p] || '').toLowerCase().split(',').filter(u => /^[a-z0-9_-]{2,30}$/.test(u)))].slice(0, 200);
  const out = {}, errors = [];
  await Promise.all([['kick', kick], ['twitch', twitch]].map(async ([p, fn]) => {
    if (!users(p).length) return;
    try { await fn(users(p), out); } catch (e) { errors.push(e.message); }
  }));
  res.setHeader('Cache-Control', errors.length ? 'no-store' : 's-maxage=60, stale-while-revalidate=30');
  res.status(200).json({ status: out, errors });
};
