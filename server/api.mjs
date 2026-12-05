// Accounts and cloud saves for Bannerfall. Zero dependencies: node:crypto for password
// hashing and tokens, node:sqlite (via store.mjs) for storage.
//
// Security model
// - Passwords: scrypt (N=2^15, r=8, p=1) with a random 16-byte salt, compared in constant time.
// - Sessions: random 32-byte token in an HttpOnly, SameSite=Lax cookie (Secure over HTTPS).
//   Only a SHA-256 hash of the token is stored, so a leaked database cannot be replayed.
// - CSRF: every state-changing request must be JSON (forms cannot send that cross-site
//   without a CORS preflight, which this server never grants) and, when the browser sends
//   an Origin header, it must match this host.
// - Abuse: per-IP and per-username attempt limits on sign-in and sign-up; body size caps.
import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { openStore } from './store.mjs';

const COOKIE = 'bf_session';
const SESSION_DAYS = 30;
const MAX_SAVES = 5;
const MAX_SAVE_BYTES = 2_000_000;
const MAX_BODY = MAX_SAVE_BYTES + 64_000;
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const USERNAME_RE = /^[A-Za-z0-9_-]{3,20}$/;

const now = () => Date.now();
const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const scryptAsync = (pw, salt, keylen) => new Promise((res, rej) => scrypt(pw, salt, keylen, SCRYPT, (e, k) => (e ? rej(e) : res(k))));

export async function hashPassword(pw) {
  const salt = randomBytes(16), key = await scryptAsync(pw.normalize('NFKC'), salt, 32);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function verifyPassword(pw, stored) {
  const [alg, N, r, p, saltB64, keyB64] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await new Promise((res, rej) => scrypt(pw.normalize('NFKC'), Buffer.from(saltB64, 'base64'), expected.length, { N: +N, r: +r, p: +p, maxmem: SCRYPT.maxmem }, (e, k) => (e ? rej(e) : res(k))));
  return key.length === expected.length && timingSafeEqual(key, expected);
}
// A real hash to compare against when the username does not exist, so response time
// does not reveal which usernames are registered.
let DUMMY_HASH = null;
const dummyHash = async () => (DUMMY_HASH ??= await hashPassword(randomBytes(12).toString('hex')));

class HttpError extends Error { constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; } }

/** Simple fixed-window limiter kept in memory. */
function limiter(max, windowMs) {
  const hits = new Map();
  setInterval(() => { const t = now(); for (const [k, v] of hits) if (v.reset < t) hits.delete(k); }, windowMs).unref();
  return {
    hit(key) {
      const t = now(); let v = hits.get(key);
      if (!v || v.reset < t) { v = { n: 0, reset: t + windowMs }; hits.set(key, v); }
      v.n++;
      if (v.n > max) throw new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.', { retryAfter: Math.ceil((v.reset - t) / 1000) });
    },
    clear(key) { hits.delete(key); },
  };
}

function parseCookies(h) {
  const out = {};
  for (const part of String(h || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    const k = part.slice(0, i).trim(), v = part.slice(i + 1).trim();
    if (k) { try { out[k] = decodeURIComponent(v); } catch { /* ignore malformed */ } }
  }
  return out;
}
// Behind Railway's edge proxy the real client address is the last X-Forwarded-For hop
// (earlier entries can be forged by the client). Without a trusted proxy, ignore the header.
const clientIp = (req, trustProxy) => (trustProxy && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || req.socket.remoteAddress || '?';
const isHttps = (req) => req.socket.encrypted || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';

function readJson(req) {
  return new Promise((resolve, reject) => {
    const type = String(req.headers['content-type'] || '');
    if (!type.toLowerCase().startsWith('application/json')) { reject(new HttpError(415, 'Expected JSON')); req.resume(); return; }
    const len = Number(req.headers['content-length'] || 0);
    if (len > MAX_BODY) { reject(new HttpError(413, 'That save is too large')); req.resume(); return; }
    const chunks = []; let size = 0, done = false;
    req.on('data', (c) => {
      if (done) return;
      size += c.length;
      if (size > MAX_BODY) { done = true; reject(new HttpError(413, 'That save is too large')); req.resume(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (done) return;
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(new HttpError(400, 'Malformed JSON')); }
    });
    req.on('error', (e) => { if (!done) reject(e); });
  });
}

/** Keep only the summary fields the title screen shows; never trust client strings. */
function cleanMeta(m) {
  const s = (v, n = 40) => (typeof v === 'string' ? v.slice(0, n) : '');
  const i = (v) => (Number.isFinite(v) ? Math.max(-1e9, Math.min(1e9, Math.round(v))) : 0);
  m = m && typeof m === 'object' ? m : {};
  return { team: s(m.team, 30), abbr: s(m.abbr, 4), color: /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : '#3d8bff', emblem: s(m.emblem, 12), season: i(m.season), stage: s(m.stage, 30), record: s(m.record, 12), money: i(m.money) };
}
function checkSaveData(data) {
  if (typeof data !== 'string' || !data.length) throw new HttpError(400, 'Missing save data');
  if (Buffer.byteLength(data) > MAX_SAVE_BYTES) throw new HttpError(413, 'That save is too large');
  let g; try { g = JSON.parse(data); } catch { throw new HttpError(400, 'Save data is not valid'); }
  if (!g || typeof g !== 'object' || !Array.isArray(g.teams) || typeof g.season !== 'number') throw new HttpError(400, 'Save data is not a Bannerfall career');
}
const cleanName = (n) => (typeof n === 'string' ? n.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) : '') || 'Career';

export function createApi({ dataDir, trustProxy = false }) {
  const store = openStore(dataDir), { q } = store;
  const ipLimit = limiter(30, 15 * 60_000);       // sign-in/sign-up attempts per IP
  const nameLimit = limiter(10, 15 * 60_000);     // failed sign-ins per username
  const writeLimit = limiter(240, 10 * 60_000);   // save writes per user
  setInterval(() => q.purgeSessions.run(now()), 6 * 3600_000).unref();

  function setSession(req, res, userId) {
    const token = randomBytes(32).toString('base64url'), exp = now() + SESSION_DAYS * 86400_000;
    q.addSession.run(sha256(token), userId, now(), exp);
    res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${isHttps(req) ? '; Secure' : ''}`);
    return token;
  }
  function clearCookie(req, res) {
    res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps(req) ? '; Secure' : ''}`);
  }
  function auth(req) {
    const tok = parseCookies(req.headers.cookie)[COOKIE];
    if (!tok || tok.length > 100) return null;
    const h = sha256(tok), s = q.session.get(h);
    if (!s || s.expires_at < now()) { if (s) q.delSession.run(h); return null; }
    // sliding expiry, refreshed at most once a day
    if (s.expires_at - now() < (SESSION_DAYS - 1) * 86400_000) q.touchSession.run(now() + SESSION_DAYS * 86400_000, h);
    return { id: s.user_id, username: s.username, tokenHash: h };
  }
  const need = (req) => { const u = auth(req); if (!u) throw new HttpError(401, 'Please sign in'); return u; };
  const listFor = (uid) => q.listSaves.all(uid).map((r) => ({ id: r.id, name: r.name, meta: JSON.parse(r.meta), version: r.version, updatedAt: r.updated_at, size: r.size }));

  function checkOrigin(req) {
    const origin = req.headers.origin;
    if (!origin) return; // same-origin fetches from older browsers, curl, tests
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    let oh; try { oh = new URL(origin).host; } catch { throw new HttpError(403, 'Bad origin'); }
    if (oh !== host) throw new HttpError(403, 'Cross-site request refused');
  }

  async function route(req, res, path) {
    const m = req.method;
    if (m !== 'GET' && m !== 'HEAD') checkOrigin(req);

    if (path === '/api/me' && m === 'GET') { const u = auth(req); return { user: u ? { username: u.username } : null }; }

    if ((path === '/api/register' || path === '/api/login') && m === 'POST') {
      const ip = clientIp(req, trustProxy); ipLimit.hit(ip);
      const b = await readJson(req);
      const username = typeof b.username === 'string' ? b.username.trim() : '', password = typeof b.password === 'string' ? b.password : '';
      if (path === '/api/register') {
        if (!USERNAME_RE.test(username)) throw new HttpError(400, 'Usernames are 3–20 letters, numbers, _ or -.');
        if (password.length < 8) throw new HttpError(400, 'Passwords need at least 8 characters.');
        if (password.length > 200) throw new HttpError(400, 'That password is too long.');
        if (password.toLowerCase() === username.toLowerCase()) throw new HttpError(400, 'Your password cannot be your username.');
        if (q.userByName.get(username)) throw new HttpError(409, 'That username is taken.');
        const hash = await hashPassword(password);
        let id;
        try { id = Number(q.addUser.run(username, hash, now()).lastInsertRowid); } catch { throw new HttpError(409, 'That username is taken.'); }
        setSession(req, res, id); res.statusCode = 201;
        return { user: { username } };
      }
      const key = username.toLowerCase(); nameLimit.hit('try:' + key);
      const u = username && password && password.length <= 200 ? q.userByName.get(username) : null;
      const ok = u ? await verifyPassword(password, u.pass_hash) : (await verifyPassword(password || 'x', await dummyHash()), false);
      if (!ok) throw new HttpError(401, 'Wrong username or password.');
      nameLimit.clear('try:' + key);
      setSession(req, res, u.id);
      return { user: { username: u.username } };
    }

    if (path === '/api/logout' && m === 'POST') {
      const u = auth(req); if (u) q.delSession.run(u.tokenHash);
      clearCookie(req, res); return { ok: true };
    }

    if (path === '/api/password' && m === 'POST') {
      const u = need(req); ipLimit.hit(clientIp(req, trustProxy));
      const b = await readJson(req), row = q.userById.get(u.id);
      if (typeof b.current !== 'string' || !(await verifyPassword(b.current, row.pass_hash))) throw new HttpError(401, 'Your current password is wrong.');
      if (typeof b.next !== 'string' || b.next.length < 8 || b.next.length > 200) throw new HttpError(400, 'New passwords need at least 8 characters.');
      q.setPass.run(await hashPassword(b.next), u.id);
      q.delUserSessions.run(u.id, u.tokenHash); // sign out every other device
      return { ok: true };
    }

    if (path === '/api/account' && m === 'DELETE') {
      const u = need(req); ipLimit.hit(clientIp(req, trustProxy));
      const b = await readJson(req), row = q.userById.get(u.id);
      if (typeof b.password !== 'string' || !(await verifyPassword(b.password, row.pass_hash))) throw new HttpError(401, 'Your password is wrong.');
      q.delUser.run(u.id); clearCookie(req, res);
      return { ok: true };
    }

    if (path === '/api/saves' && m === 'GET') { const u = need(req); return { saves: listFor(u.id), max: MAX_SAVES }; }

    if (path === '/api/saves' && m === 'POST') {
      const u = need(req); writeLimit.hit('u' + u.id);
      const b = await readJson(req); checkSaveData(b.data);
      if (q.countSaves.get(u.id).n >= MAX_SAVES) throw new HttpError(409, `Your account already holds ${MAX_SAVES} careers. Delete one to make room.`, { code: 'full' });
      const id = randomBytes(9).toString('base64url'), t = now();
      q.addSave.run(id, u.id, cleanName(b.name), JSON.stringify(cleanMeta(b.meta)), b.data, t, t);
      res.statusCode = 201;
      return { id, version: 1, updatedAt: t };
    }

    const sm = /^\/api\/saves\/([A-Za-z0-9_-]{6,20})$/.exec(path);
    if (sm) {
      const u = need(req), id = sm[1];
      if (m === 'GET') {
        const r = q.getSave.get(id, u.id); if (!r) throw new HttpError(404, 'Career not found');
        return { id: r.id, name: r.name, meta: JSON.parse(r.meta), data: r.data, version: r.version, updatedAt: r.updated_at };
      }
      if (m === 'PUT') {
        writeLimit.hit('u' + u.id);
        const b = await readJson(req); checkSaveData(b.data);
        const cur = q.getSave.get(id, u.id); if (!cur) throw new HttpError(404, 'Career not found');
        if (!b.force && Number(b.baseVersion) !== cur.version) throw new HttpError(409, 'This career was saved from another device.', { code: 'conflict', version: cur.version, updatedAt: cur.updated_at });
        const t = now();
        q.putSave.run(cleanName(b.name ?? cur.name), JSON.stringify(cleanMeta(b.meta)), b.data, t, id, u.id);
        return { id, version: cur.version + 1, updatedAt: t };
      }
      if (m === 'DELETE') { q.delSave.run(id, u.id); return { ok: true }; }
    }
    throw new HttpError(404, 'Not found');
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith('/api/')) return false;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    let status = 200, body;
    try { body = await route(req, res, url.pathname); status = res.statusCode && res.statusCode !== 200 ? res.statusCode : 200; }
    catch (e) {
      if (e instanceof HttpError) { status = e.status; body = { error: e.message, ...(e.extra || {}) }; if (e.extra?.retryAfter) res.setHeader('Retry-After', String(e.extra.retryAfter)); }
      else { console.error('API error', e); status = 500; body = { error: 'Something went wrong on the server.' }; }
    }
    const out = JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(out) });
    res.end(req.method === 'HEAD' ? undefined : out);
    return true;
  }
  return { handle, close: store.close };
}
