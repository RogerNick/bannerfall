// Account screens: sign in / create account, account panel with cloud careers, conflicts.
import { U } from '../core/util.ts';
import { G, store } from '../game/state.ts';
import {
  acct, careerMeta, changePassword, deleteAccount, deleteCloud, linked, listCloud, login, logout, openCloud,
  register, resolveConflict, uploadCurrent, type CloudSave,
} from '../net/account.ts';
import { sfx } from '../audio/audio.ts';
import { $, closeModal, emblem, icon, modal, toast } from './widgets.ts';

const ago = (t: number) => {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 50) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString();
};

/** Small status label for the in-game top bar. */
export function cloudBadge() {
  if (!acct.ready) return '';
  if (!acct.user) return `<button class="btn small" data-act="signin" aria-label="Sign in to save careers to an account">${icon('user')}<span>Sign in</span></button>`;
  const L = linked();
  const st = !L ? ['Not in cloud', 'mute'] : acct.status === 'saving' ? ['Saving…', 'mute'] : acct.status === 'synced' ? ['Saved to cloud', 'good'] : acct.status === 'offline' ? ['Offline', 'gold'] : acct.status === 'conflict' ? ['Needs attention', 'bad'] : acct.status === 'error' ? ['Sync problem', 'bad'] : ['Not in cloud', 'mute'];
  return `<button class="btn small cloudb" data-act="account" aria-label="Account: ${U.esc(acct.user.username)}, ${st[0]}">${icon('cloud')}<span><b>${U.esc(acct.user.username)}</b><small class="${st[1]}">${st[0]}</small></span></button>`;
}
/** Corner button on the title screen. */
export function titleAccountChip() {
  if (!acct.ready) return '';
  return acct.user
    ? `<button class="btn small" data-act="account">${icon('user')}<span>${U.esc(acct.user.username)}</span></button>`
    : `<button class="btn small" data-act="signin">${icon('user')}<span>Sign in / Create account</span></button>`;
}

export function signInModal(mode: 'in' | 'up' = 'in', msg = '') {
  const up = mode === 'up';
  modal(`<div class="tabs" role="tablist"><button role="tab" class="${up ? '' : 'on'}" aria-selected="${!up}" data-act="authtab" data-v="in">Sign in</button><button role="tab" class="${up ? 'on' : ''}" aria-selected="${up}" data-act="authtab" data-v="up">Create account</button></div>
    <form id="authForm" data-mode="${mode}" class="authf" autocomplete="on" novalidate>
      <p class="muted" style="margin:0">${up ? 'An account keeps your careers safe and lets you continue them on any device.' : 'Sign in to load your careers and keep them backed up.'}</p>
      <label>Username<input type="text" id="authUser" name="username" autocomplete="username" maxlength="20" required ${up ? 'pattern="[A-Za-z0-9_\\-]{3,20}"' : ''} spellcheck="false" autocapitalize="off"></label>
      ${up ? '<div class="hint">3–20 letters, numbers, _ or -</div>' : ''}
      <label>Password<input type="password" id="authPass" name="password" autocomplete="${up ? 'new-password' : 'current-password'}" maxlength="200" required></label>
      ${up ? '<label>Confirm password<input type="password" id="authPass2" autocomplete="new-password" maxlength="200" required></label><div class="hint">At least 8 characters. There is no email or password reset, so keep it somewhere safe.</div>' : ''}
      <div class="err" id="authErr" role="alert">${U.esc(msg)}</div>
      <div class="row" style="justify-content:space-between"><button type="button" class="btn" data-act="closemodal">Cancel</button><button type="submit" class="btn primary" id="authGo">${up ? 'Create account' : 'Sign in'}</button></div>
    </form>`);
  setTimeout(() => ($('#authUser') as HTMLInputElement)?.focus(), 30);
}

/** Handle the sign-in / sign-up form. Returns true when the user ends up signed in. */
export async function submitAuth(form: HTMLFormElement): Promise<boolean> {
  const up = form.dataset.mode === 'up';
  const u = ($('#authUser') as HTMLInputElement).value.trim(), p = ($('#authPass') as HTMLInputElement).value;
  const err = $('#authErr'), go = $('#authGo') as HTMLButtonElement;
  const fail = (m: string) => { err.textContent = m; sfx('error'); go.disabled = false; return false; };
  if (!u || !p) return fail('Enter a username and password.');
  if (up) {
    if (!/^[A-Za-z0-9_-]{3,20}$/.test(u)) return fail('Usernames are 3–20 letters, numbers, _ or -.');
    if (p.length < 8) return fail('Passwords need at least 8 characters.');
    if (p !== ($('#authPass2') as HTMLInputElement).value) return fail('The passwords do not match.');
  }
  go.disabled = true; err.textContent = '';
  const e = up ? await register(u, p) : await login(u, p);
  if (e) return fail(e);
  sfx('fanfare');
  toast(up ? `Welcome, ${acct.user.username}! Your account is ready.` : `Signed in as ${acct.user.username}`);
  closeModal();
  return true;
}

/** After signing in, offer to back up a career that exists only on this device. */
export function offerUpload(after?: () => void) {
  if (!acct.user || !store.get() || linked()) { after?.(); return; }
  let name = 'your career', season = '';
  try { const g = JSON.parse(store.get()); const t = g.teams[g.user]; name = t.name; season = ` (Season ${g.season})`; } catch { /* ignore */ }
  modal(`<h3 style="font-size:26px">Save your career to your account?</h3>
    <p><b>${U.esc(name)}</b>${season} is saved only on this device. Add it to your account to back it up and continue it anywhere. It will then save to your account automatically.</p>
    <div class="row" style="justify-content:flex-end"><button class="btn" data-act="closemodal">Not now</button><button class="btn primary" data-act="uploadlocal">Save to my account</button></div>`);
  pendingAfter = after || null;
}
let pendingAfter: (() => void) | null = null;
export async function uploadLocal() {
  const raw = store.get();
  if (!G && raw) { const { loadSave } = await import('../game/state.ts'); loadSave(raw); }
  const e = await uploadCurrent();
  if (e) { toast(e); sfx('error'); return; }
  sfx('upgrade'); toast('Career saved to your account'); closeModal();
  const f = pendingAfter; pendingAfter = null; f?.();
}

function careerCard(s: CloudSave, current: boolean, where: 'title' | 'panel') {
  const m = s.meta;
  return `<div class="ccar ${current ? 'cur' : ''}">${emblem({ id: 'cc' + s.id, name: m.team || s.name, color: m.color, emblem: m.emblem || 'star' }, 34)}
    <div style="flex:1;min-width:0"><b>${U.esc(m.team || s.name)}</b>${current ? ' <span class="tag gold">On this device</span>' : ''}
    <div class="muted" style="font-size:13px">Season ${m.season} · ${U.esc(m.stage)} · ${U.esc(m.record)} · saved ${ago(s.updatedAt)}</div></div>
    <button class="btn small ${where === 'title' ? 'primary' : ''}" data-act="cloudload" data-v="${s.id}">${current ? 'Continue' : 'Load'}</button>
    ${where === 'panel' ? `<button class="btn small danger" data-act="clouddel" data-v="${s.id}" aria-label="Delete ${U.esc(m.team || s.name)} from your account">Delete</button>` : ''}</div>`;
}
/** Cloud career list for the title screen (rendered into #titleCloud). */
export async function renderTitleCloud() {
  const host = document.getElementById('titleCloud'); if (!host) return;
  if (!acct.user) { host.innerHTML = ''; return; }
  host.innerHTML = '<div class="muted" style="font-size:13px">Loading your careers…</div>';
  const r = await listCloud();
  if (!document.getElementById('titleCloud')) return;
  if ('error' in r) { host.innerHTML = `<div class="muted" style="font-size:13px">${U.esc(r.error)}</div>`; return; }
  const L = linked();
  host.innerHTML = r.saves.length
    ? `<div class="cloudlist"><div class="muted cl-h">Your careers · ${r.saves.length}/${r.max}</div>${r.saves.map((s) => careerCard(s, !!L && L.id === s.id, 'title')).join('')}</div>`
    : `<div class="muted" style="font-size:13px">No careers in your account yet. Start one, or continue a career on this device and it will be offered for upload.</div>`;
}

export async function accountModal() {
  if (!acct.user) { signInModal(); return; }
  const L = linked();
  const local = (() => { try { const g = JSON.parse(store.get() || 'null'); return g ? { name: g.teams[g.user].name, season: g.season } : null; } catch { return null; } })();
  const status = L
    ? acct.status === 'conflict' ? '<span class="bad">This career was also changed on another device.</span> <button class="btn small" data-act="showconflict">Resolve</button>'
      : acct.status === 'offline' ? '<span class="gold">Offline. Changes will upload when you reconnect.</span>'
      : acct.status === 'error' ? `<span class="bad">${U.esc(acct.error || 'Sync problem')}</span> <button class="btn small" data-act="syncnow">Retry</button>`
      : acct.status === 'saving' ? 'Saving…' : `<span class="good">Saved to your account${acct.lastSync ? ' ' + ago(acct.lastSync) : ''}.</span>`
    : local ? `<span class="muted">${U.esc(local.name)} is only on this device.</span> <button class="btn small primary" data-act="uploadlocal">Save it to my account</button>` : '<span class="muted">No career on this device.</span>';
  modal(`<div class="row" style="justify-content:space-between"><h3 style="font-size:28px">${icon('user')} ${U.esc(acct.user.username)}</h3><button class="btn small" data-act="dologout">Sign out</button></div>
    <div class="card" style="background:var(--bg2);margin:10px 0"><b>This device</b><div style="margin-top:4px">${status}</div></div>
    <h4 style="font-size:20px;margin:12px 0 6px">Careers in your account</h4><div id="panelCloud"><div class="muted">Loading…</div></div>
    <details class="acc-more"><summary>Change password</summary>
      <form id="pwForm" class="authf"><label>Current password<input type="password" id="pwCur" autocomplete="current-password" required></label><label>New password<input type="password" id="pwNew" autocomplete="new-password" required></label><div class="err" id="pwErr" role="alert"></div><div style="text-align:right"><button class="btn" type="submit">Change password</button></div><div class="hint">Changing your password signs out your other devices.</div></form></details>
    <details class="acc-more"><summary>Delete account</summary>
      <form id="delForm" class="authf"><p class="muted" style="margin:0">This permanently deletes your account and every career saved in it. Careers saved on this device stay here.</p><label>Password<input type="password" id="delPass" autocomplete="current-password" required></label><div class="err" id="delErr" role="alert"></div><div style="text-align:right"><button class="btn danger" type="submit">Delete my account</button></div></form></details>
    <div style="text-align:right;margin-top:12px"><button class="btn primary" data-act="closemodal">Done</button></div>`);
  const r = await listCloud(); const host = document.getElementById('panelCloud'); if (!host) return;
  if ('error' in r) { host.innerHTML = `<div class="muted">${U.esc(r.error)}</div>`; return; }
  host.innerHTML = r.saves.length ? r.saves.map((s) => careerCard(s, !!L && L.id === s.id, 'panel')).join('') + `<div class="muted" style="font-size:13px;margin-top:4px">${r.saves.length} of ${r.max} career slots used.</div>` : '<div class="muted">None yet.</div>';
}

export async function submitPassword() {
  const err = $('#pwErr');
  const cur = ($('#pwCur') as HTMLInputElement).value, nx = ($('#pwNew') as HTMLInputElement).value;
  if (nx.length < 8) { err.textContent = 'New passwords need at least 8 characters.'; return; }
  const e = await changePassword(cur, nx);
  if (e) { err.textContent = e; sfx('error'); return; }
  sfx('select'); toast('Password changed'); closeModal();
}
export async function submitDelete(onDone: () => void) {
  const e = await deleteAccount(($('#delPass') as HTMLInputElement).value);
  if (e) { $('#delErr').textContent = e; sfx('error'); return; }
  closeModal(); toast('Your account was deleted'); onDone();
}
export async function doLogout(onDone: () => void) {
  await logout(); closeModal(); sfx('release'); toast('Signed out. This device keeps its own copy of your career.'); onDone();
}
export async function cloudDelete(id: string, confirmed: boolean) {
  if (!confirmed) {
    modal(`<h3 style="font-size:24px">Delete this career from your account?</h3><p class="muted">It cannot be recovered from your account afterwards. If it is the career on this device, the copy on this device stays.</p>
      <div class="row" style="justify-content:flex-end"><button class="btn" data-act="account">Cancel</button><button class="btn danger" data-act="clouddelyes" data-v="${id}">Delete</button></div>`);
    return;
  }
  const e = await deleteCloud(id);
  if (e) { toast(e); sfx('error'); } else { sfx('release'); toast('Career deleted from your account'); }
  accountModal();
}
/** Load a cloud career, confirming first if it would replace an unsynced career on this device. */
export async function cloudLoad(id: string, confirmed: boolean, onLoaded: () => void) {
  const L = linked();
  if (!confirmed && store.get() && !(L && L.id === id) && !L) {
    let name = 'the career on this device'; try { const g = JSON.parse(store.get()); name = g.teams[g.user].name; } catch { /* ignore */ }
    modal(`<h3 style="font-size:24px">Replace the career on this device?</h3><p><b>${U.esc(name)}</b> is not saved to your account, so loading another career will remove it from this device.</p>
      <div class="row" style="justify-content:flex-end;flex-wrap:wrap"><button class="btn" data-act="closemodal">Cancel</button><button class="btn" data-act="uploadlocal">Save it to my account first</button><button class="btn danger" data-act="cloudloadyes" data-v="${id}">Replace it</button></div>`);
    return;
  }
  const e = await openCloud(id);
  if (e) { toast(e); sfx('error'); return; }
  closeModal(); onLoaded();
}
export function conflictModal() {
  const c = acct.conflict;
  modal(`<h3 style="font-size:26px">Which version should we keep?</h3>
    <p>This career was saved to your account from another device${c ? ` (${ago(c.updatedAt)})` : ''} after this device last synced. Both copies have changes.</p>
    <div class="grid" style="grid-template-columns:1fr 1fr;gap:10px"><div class="card" style="background:var(--bg2)"><b>This device</b><div class="muted" style="font-size:13px">${G ? `Season ${G.season} · ${U.esc(careerMeta().stage)} · ${U.esc(careerMeta().record)}` : ''}</div><button class="btn primary small" style="margin-top:8px" data-act="keepdevice">Keep this device's</button></div>
    <div class="card" style="background:var(--bg2)"><b>Your account</b><div class="muted" style="font-size:13px">The copy saved from the other device</div><button class="btn small" style="margin-top:8px" data-act="keepcloud">Use the account's</button></div></div>
    <p class="muted" style="font-size:13px">The version you don't keep is replaced.</p>`);
}
export async function keep(which: 'device' | 'cloud', onCloud: () => void) {
  const e = await resolveConflict(which);
  if (e) { toast(e); sfx('error'); return; }
  closeModal(); toast(which === 'device' ? "Kept this device's version" : "Loaded your account's version");
  if (which === 'cloud') onCloud();
}
