// Accounts API tests: run against a real HTTP server on a temporary database.
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApi } from '../server/api.mjs';

let fails = 0, passes = 0;
const check = (cond, msg) => { if (cond) passes++; else { fails++; console.error('FAIL:', msg); } };

const dir = mkdtempSync(join(tmpdir(), 'bf-api-'));
const api = createApi({ dataDir: dir, trustProxy: true });
const server = createServer((req, res) => api.handle(req, res).then((h) => { if (!h) res.writeHead(404).end(); }));
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let ipN = 0;
/** Tiny client with its own cookie jar. Each client gets its own forwarded IP. */
function client() {
  let cookie = '';
  const ip = `10.0.0.${++ipN}`;
  return async (method, path, body, headers = {}) => {
    const h = { 'X-Forwarded-For': ip, ...headers };
    if (cookie) h.Cookie = cookie;
    if (body !== undefined && !h['Content-Type']) h['Content-Type'] = 'application/json';
    const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const sc = r.headers.get('set-cookie');
    if (sc) { const v = sc.split(';')[0]; cookie = v.endsWith('=') ? '' : v; }
    let json = null; try { json = await r.json(); } catch { /* empty */ }
    return { status: r.status, json, setCookie: sc };
  };
}
const save = (season = 1, extra = {}) => JSON.stringify({ teams: [{ name: 'Nova' }], season, ...extra });
const meta = { team: 'Nova Knights', abbr: 'NVK', color: '#3d8bff', emblem: 'wolf', season: 1, stage: 'Week 1 of 7', record: '0–0', money: 800 };

const a = client(), b = client(), c2 = client();

// --- sign up / sign in ---
check((await a('GET', '/api/me')).json.user === null, 'anonymous /me is null');
check((await a('POST', '/api/register', { username: 'ab', password: 'longenough' })).status === 400, 'short username rejected');
check((await a('POST', '/api/register', { username: 'bad name!', password: 'longenough' })).status === 400, 'invalid username rejected');
check((await a('POST', '/api/register', { username: 'coach', password: 'short' })).status === 400, 'short password rejected');
check((await a('POST', '/api/register', { username: 'coach', password: 'coach' })).status === 400, 'password = username rejected');
let r = await a('POST', '/api/register', { username: 'Coach_1', password: 'hunter2hunter2' });
check(r.status === 201 && r.json.user.username === 'Coach_1', 'register ok');
check(/HttpOnly/i.test(r.setCookie) && /SameSite=Lax/i.test(r.setCookie) && !/Secure/i.test(r.setCookie), 'cookie flags (no Secure over http)');
check((await a('GET', '/api/me')).json.user?.username === 'Coach_1', '/me after register');
check((await b('POST', '/api/register', { username: 'coach_1', password: 'anotherpass' })).status === 409, 'usernames are case-insensitive unique');
check((await b('POST', '/api/login', { username: 'coach_1', password: 'wrongpass' })).status === 401, 'wrong password 401');
check((await b('POST', '/api/login', { username: 'nobody', password: 'whatever1' })).status === 401, 'unknown user 401 (same message)');
r = await b('POST', '/api/login', { username: 'COACH_1', password: 'hunter2hunter2' });
check(r.status === 200 && r.json.user.username === 'Coach_1', 'login ok, any case');

// --- CSRF / transport rules ---
check((await a('POST', '/api/saves', { name: 'x', meta, data: save() }, { Origin: 'https://evil.example' })).status === 403, 'cross-origin write refused');
check((await a('POST', '/api/saves', 'name=x', { 'Content-Type': 'application/x-www-form-urlencoded' })).status === 415, 'form-encoded write refused');
check((await a('POST', '/api/saves', '{bad json')).status === 400, 'malformed JSON 400');
check((await c2('GET', '/api/saves')).status === 401, 'saves need sign-in');

// --- saves ---
r = await a('POST', '/api/saves', { name: 'Nova Knights', meta: { ...meta, color: 'javascript:alert(1)', team: 'x'.repeat(500) }, data: save() });
check(r.status === 201 && r.json.version === 1, 'create save');
const id = r.json.id;
let list = (await a('GET', '/api/saves')).json;
check(list.saves.length === 1 && list.max === 5, 'list saves');
check(list.saves[0].meta.color === '#3d8bff' && list.saves[0].meta.team.length === 30, 'meta is sanitised');
check((await a('POST', '/api/saves', { name: 'x', meta, data: '{"not":"a career"}' })).status === 400, 'non-career data rejected');
check((await a('POST', '/api/saves', { name: 'x', meta, data: 'x'.repeat(2_100_000) })).status === 413, 'oversized save rejected');
r = await b('GET', '/api/saves/' + id);
check(r.status === 200 && JSON.parse(r.json.data).season === 1, 'same user on second device reads save');
r = await a('PUT', '/api/saves/' + id, { meta, data: save(2), baseVersion: 1 });
check(r.status === 200 && r.json.version === 2, 'update with matching version');
r = await b('PUT', '/api/saves/' + id, { meta, data: save(3), baseVersion: 1 });
check(r.status === 409 && r.json.code === 'conflict' && r.json.version === 2, 'stale write is a conflict');
r = await b('PUT', '/api/saves/' + id, { meta, data: save(3), baseVersion: 1, force: true });
check(r.status === 200 && r.json.version === 3, 'forced write wins');
const other = client();
await other('POST', '/api/register', { username: 'rival', password: 'rivalpass1' });
check((await other('GET', '/api/saves/' + id)).status === 404, "other users cannot read someone else's save");
check((await other('PUT', '/api/saves/' + id, { meta, data: save(9), baseVersion: 3, force: true })).status === 404, "other users cannot overwrite it");
check((await other('DELETE', '/api/saves/' + id)).status === 200 && (await a('GET', '/api/saves/' + id)).status === 200, "other users cannot delete it");
for (let i = 0; i < 4; i++) await a('POST', '/api/saves', { name: 'C' + i, meta, data: save() });
r = await a('POST', '/api/saves', { name: 'sixth', meta, data: save() });
check(r.status === 409 && r.json.code === 'full', 'max 5 careers per account');
check((await a('DELETE', '/api/saves/' + id)).status === 200 && (await a('GET', '/api/saves')).json.saves.length === 4, 'delete save');

// --- password change signs out other devices ---
check((await a('POST', '/api/password', { current: 'nope', next: 'newpassword1' })).status === 401, 'password change needs current password');
check((await a('POST', '/api/password', { current: 'hunter2hunter2', next: 'newpassword1' })).status === 200, 'password changed');
check((await a('GET', '/api/me')).json.user?.username === 'Coach_1', 'this device stays signed in');
check((await b('GET', '/api/me')).json.user === null, 'other devices signed out');
check((await b('POST', '/api/login', { username: 'Coach_1', password: 'hunter2hunter2' })).status === 401, 'old password no longer works');
check((await b('POST', '/api/login', { username: 'Coach_1', password: 'newpassword1' })).status === 200, 'new password works');

// --- logout ---
check((await b('POST', '/api/logout', {})).status === 200 && (await b('GET', '/api/me')).json.user === null, 'logout ends session');

// --- brute force limit per username ---
const atk = client();
let limited = false;
for (let i = 0; i < 12; i++) { const x = await atk('POST', '/api/login', { username: 'rival', password: 'guess' + i }); if (x.status === 429) limited = true; }
check(limited, 'repeated failed sign-ins are rate limited');

// --- delete account ---
check((await a('DELETE', '/api/account', { password: 'wrong' })).status === 401, 'account delete needs password');
check((await a('DELETE', '/api/account', { password: 'newpassword1' })).status === 200, 'account deleted');
check((await a('GET', '/api/me')).json.user === null, 'signed out after delete');
check((await b('POST', '/api/login', { username: 'Coach_1', password: 'newpassword1' })).status === 401, 'deleted account cannot sign in');

server.close(); api.close(); rmSync(dir, { recursive: true, force: true });
if (fails) { console.error(`${fails} API check(s) failed, ${passes} passed`); process.exit(1); }
console.log(`API: ALL ${passes} CHECKS PASSED`);
