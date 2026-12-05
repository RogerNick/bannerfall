// Client side of accounts: sign in/up, cloud careers, and automatic sync of the career
// on this device to the account. Works offline; sync resumes when the server is reachable.
import { weekLabel } from '../game/league.ts';
import { G, loadSave, setSaveHook, store, userTeam } from '../game/state.ts';

export type SyncStatus = 'off' | 'synced' | 'saving' | 'offline' | 'conflict' | 'error';
export interface CloudMeta { team: string; abbr: string; color: string; emblem: string; season: number; stage: string; record: string; money: number }
export interface CloudSave { id: string; name: string; meta: CloudMeta; version: number; updatedAt: number; size: number }
interface Link { username: string; id: string; version: number; dirty: boolean }

const LINK_KEY = 'bannerfall_cloud';
export const acct = {
  user: null as null | { username: string },
  ready: false,
  online: true,
  status: 'off' as SyncStatus,
  lastSync: 0,
  error: '',
  conflict: null as null | { version: number; updatedAt: number },
};

let link: Link | null = null;
try { link = JSON.parse(localStorage.getItem(LINK_KEY) || 'null'); } catch { link = null; }
const saveLink = () => { try { if (link) localStorage.setItem(LINK_KEY, JSON.stringify(link)); else localStorage.removeItem(LINK_KEY); } catch { /* ignore */ } };
export const linked = () => (link && acct.user && link.username.toLowerCase() === acct.user.username.toLowerCase() ? link : null);

const listeners = new Set<() => void>();
export function onAccountChange(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = () => listeners.forEach((f) => { try { f(); } catch (e) { console.error(e); } });
let conflictHandler: (() => void) | null = null;
export function setConflictHandler(fn: () => void) { conflictHandler = fn; }

interface Res { ok: boolean; status: number; json: any }
async function api(method: string, path: string, body?: unknown, keepalive = false): Promise<Res> {
  try {
    const r = await fetch(path, {
      method, credentials: 'same-origin', keepalive, cache: 'no-store',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let json: any = null; try { json = await r.json(); } catch { /* empty */ }
    acct.online = true;
    if (r.status === 401 && acct.user && path !== '/api/login' && path !== '/api/password' && path !== '/api/account') { acct.user = null; acct.status = 'off'; emit(); }
    return { ok: r.ok, status: r.status, json };
  } catch {
    acct.online = false;
    return { ok: false, status: 0, json: { error: 'Could not reach the server. Check your connection and try again.' } };
  }
}
const errOf = (r: Res) => (r.json && r.json.error) || (r.status === 0 ? 'Could not reach the server.' : 'Something went wrong.');

export function careerMeta(): CloudMeta {
  const t = userTeam();
  return { team: t.name, abbr: t.abbr, color: t.color, emblem: t.emblem, season: G.season, stage: weekLabel(), record: `${t.w}–${t.l}`, money: G.money };
}

/** Check the session on boot. */
export async function initAccount() {
  const r = await api('GET', '/api/me');
  acct.user = r.ok && r.json && r.json.user ? r.json.user : null;
  if (link && acct.user && link.username.toLowerCase() !== acct.user.username.toLowerCase()) { link = null; saveLink(); }
  acct.status = linked() ? (link.dirty ? 'saving' : 'synced') : 'off';
  acct.ready = true;
  emit();
  if (linked() && link.dirty) schedulePush(500);
}

export async function register(username: string, password: string) {
  const r = await api('POST', '/api/register', { username, password });
  if (!r.ok) return errOf(r);
  acct.user = r.json.user; emit(); return null;
}
export async function login(username: string, password: string) {
  const r = await api('POST', '/api/login', { username, password });
  if (!r.ok) return errOf(r);
  acct.user = r.json.user;
  if (link && link.username.toLowerCase() !== acct.user.username.toLowerCase()) { link = null; saveLink(); }
  acct.status = linked() ? 'synced' : 'off';
  emit();
  if (linked() && link.dirty) schedulePush(200);
  return null;
}
export async function logout() {
  if (linked() && link.dirty) await push();
  await api('POST', '/api/logout', {});
  acct.user = null; link = null; saveLink(); acct.status = 'off'; emit();
}
export async function changePassword(current: string, next: string) {
  const r = await api('POST', '/api/password', { current, next });
  return r.ok ? null : errOf(r);
}
export async function deleteAccount(password: string) {
  const r = await api('DELETE', '/api/account', { password });
  if (!r.ok) return errOf(r);
  acct.user = null; link = null; saveLink(); acct.status = 'off'; emit(); return null;
}

export async function listCloud(): Promise<{ saves: CloudSave[]; max: number } | { error: string }> {
  const r = await api('GET', '/api/saves');
  return r.ok ? r.json : { error: errOf(r) };
}
/** Upload the career on this device as a new cloud career and keep it in sync. */
export async function uploadCurrent(): Promise<string | null> {
  if (!acct.user || !G) return 'Sign in first.';
  const r = await api('POST', '/api/saves', { name: userTeam().name, meta: careerMeta(), data: JSON.stringify(G) });
  if (!r.ok) return errOf(r);
  link = { username: acct.user.username, id: r.json.id, version: r.json.version, dirty: false }; saveLink();
  acct.status = 'synced'; acct.lastSync = Date.now(); emit();
  return null;
}
/** Replace the career on this device with a cloud career. */
export async function openCloud(id: string): Promise<string | null> {
  const r = await api('GET', '/api/saves/' + encodeURIComponent(id));
  if (!r.ok) return errOf(r);
  if (!loadSave(r.json.data)) return 'That career could not be read.';
  store.set(r.json.data);
  link = { username: acct.user.username, id, version: r.json.version, dirty: false }; saveLink();
  acct.status = 'synced'; acct.lastSync = Date.now(); acct.conflict = null; emit();
  return null;
}
export async function deleteCloud(id: string) {
  const r = await api('DELETE', '/api/saves/' + encodeURIComponent(id));
  if (r.ok && link && link.id === id) { link = null; saveLink(); acct.status = 'off'; emit(); }
  return r.ok ? null : errOf(r);
}
/** Stop syncing this device's career (it stays on the device and in the cloud). */
export function unlink() { link = null; saveLink(); acct.status = 'off'; emit(); }

/**
 * Before continuing a linked career, make sure this device has the newest copy.
 * Returns 'cloud' if a newer cloud copy was loaded, 'conflict' if both sides changed.
 */
export async function refreshFromCloud(): Promise<'same' | 'cloud' | 'conflict' | 'unavailable'> {
  const L = linked(); if (!L) return 'same';
  const r = await api('GET', '/api/saves/' + encodeURIComponent(L.id));
  if (r.status === 404) { unlink(); return 'same'; }
  if (!r.ok) return 'unavailable';
  if (r.json.version === L.version) return 'same';
  if (!L.dirty) {
    if (!loadSave(r.json.data)) return 'unavailable';
    store.set(r.json.data); L.version = r.json.version; saveLink(); acct.status = 'synced'; emit();
    return 'cloud';
  }
  acct.conflict = { version: r.json.version, updatedAt: r.json.updatedAt }; acct.status = 'conflict'; emit();
  return 'conflict';
}

// ---- automatic sync ----
let timer = 0, inflight: Promise<void> | null = null, again = false;
function schedulePush(ms = 1500) { clearTimeout(timer); timer = window.setTimeout(() => { push(); }, ms); }

async function push(force = false): Promise<void> {
  const L = linked(); if (!L || !G) return;
  if (inflight) { again = true; return inflight; }
  acct.status = 'saving'; emit();
  const data = JSON.stringify(G);
  inflight = (async () => {
    const r = await api('PUT', '/api/saves/' + encodeURIComponent(L.id), { name: userTeam().name, meta: careerMeta(), data, baseVersion: L.version, force });
    if (r.ok) {
      L.version = r.json.version; if (!again) L.dirty = false; saveLink();
      acct.status = 'synced'; acct.lastSync = Date.now(); acct.conflict = null; acct.error = '';
    } else if (r.status === 409 && r.json && r.json.code === 'conflict') {
      acct.status = 'conflict'; acct.conflict = { version: r.json.version, updatedAt: r.json.updatedAt };
      if (conflictHandler) conflictHandler();
    } else if (r.status === 404) {
      unlink(); acct.error = 'This career was deleted from your account on another device. It is still saved on this device.';
    } else if (r.status === 0) {
      acct.status = 'offline'; schedulePush(20000);
    } else if (r.status !== 401) {
      acct.status = 'error'; acct.error = errOf(r); schedulePush(30000);
    }
    emit();
  })();
  try { await inflight; } finally {
    inflight = null;
    if (again) { again = false; if ((acct.status as SyncStatus) !== 'conflict') schedulePush(300); }
  }
}
/** Conflict resolution: keep this device's copy (overwrite the cloud) or take the cloud copy. */
export async function resolveConflict(keep: 'device' | 'cloud'): Promise<string | null> {
  const L = linked(); if (!L) return null;
  if (keep === 'device') { await push(true); return acct.status === 'synced' ? null : acct.error || 'Could not save to your account.'; }
  return openCloud(L.id);
}
export const syncNow = () => push();

setSaveHook(() => {
  const L = linked(); if (!L) return;
  L.dirty = true; saveLink();
  if (acct.status !== 'conflict') { acct.status = 'saving'; emit(); schedulePush(); }
});
// Best effort flush when the tab is hidden or closed.
document.addEventListener('visibilitychange', () => {
  const L = linked();
  if (document.visibilityState !== 'hidden' || !L || !L.dirty || inflight || acct.status === 'conflict' || !G) return;
  const data = JSON.stringify(G);
  const body = { name: userTeam().name, meta: careerMeta(), data, baseVersion: L.version };
  if (data.length < 60000) { clearTimeout(timer); api('PUT', '/api/saves/' + encodeURIComponent(L.id), body, true).then((r) => { if (r.ok) { L.version = r.json.version; L.dirty = false; saveLink(); } }); }
  else push();
});
window.addEventListener('online', () => { if (linked() && link.dirty) schedulePush(200); });
