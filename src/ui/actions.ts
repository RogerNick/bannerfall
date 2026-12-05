// Every [data-act] button in the game is routed through this one delegation table.
import { U } from '../core/util.ts';
import { FAC, FAC_COST } from '../data/league.ts';
import { addNews } from '../game/league.ts';
import { ovr, salaryFor, signFee, starters } from '../game/players.ts';
import { advance } from '../game/season.ts';
import { G, exportCode, importCode, pById, save, userTeam } from '../game/state.ts';
import { audioState, setAudio, sfx, unlockAudio } from '../audio/audio.ts';
import { MATCH_ACT, onResize, startMatch } from './match.ts';
import { beginNewSeason, letGo, resign, showSeasonReview, showWeekSummary, startOffseason } from './flow.ts';
import { go, refresh, renderShell } from './screens.ts';
import { TITLE_ACT, showTitle, titleResize } from './title.ts';
import { $, closeModal, modal, toast } from './widgets.ts';
import { acct, syncNow, unlink } from '../net/account.ts';
import {
  accountModal, cloudDelete, cloudLoad, conflictModal, doLogout, keep, offerUpload, signInModal, submitAuth, submitDelete,
  submitPassword, uploadLocal,
} from './accountUI.ts';
import { renderMenu, renderTitleAccount, enterGame } from './title.ts';
import { resetTutorial, skipTutorial } from './tutorial.ts';
import { startMainTour } from './tours.ts';
import { abortMatch } from './match.ts';

const inGame = () => !$('#app').hidden;
/** After account changes, refresh whichever screen is showing. */
export function refreshAccountViews() {
  if (inGame()) { const slot = document.getElementById('cloudSlot'); if (slot) renderShell(); }
  else renderTitleAccount();
}
/** A cloud career was loaded: open it. */
function openLoaded() {
  abortMatch();
  if (inGame()) { go('home'); toast('Career loaded'); } else enterGame();
}

const ta = (id: string, extra = '') => `<textarea id="${id}" ${extra} style="width:100%;height:140px;background:var(--bg2);color:var(--ink);border:1px solid var(--line);border-radius:8px;font-size:12px;padding:8px"></textarea>`;

function audioModal() {
  const sl = (id: string, label: string, v: number) => `<label class="audio-row"><span>${label}</span><input type="range" id="${id}" min="0" max="100" value="${Math.round(v * 100)}" aria-label="${label} volume"><b id="${id}Val" class="num">${Math.round(v * 100)}</b></label>`;
  modal(`<h3 style="font-size:26px">Audio</h3>
    <p class="muted" style="margin-top:0">All music and effects are synthesized live in your browser.</p>
    ${sl('volMusic', 'Music', audioState.music)}${sl('volSfx', 'Effects', audioState.sfx)}
    <label class="audio-row"><span>Mute everything</span><input type="checkbox" id="volMute" ${audioState.muted ? 'checked' : ''}></label>
    <div class="row" style="justify-content:space-between;margin-top:14px"><button class="btn small" data-act="sfxtest">Test sound</button><button class="btn primary" data-act="closemodal">Done</button></div>`);
}

export const ACT: Record<string, (d: DOMStringMap, el?: HTMLElement) => void> = {
  nav: (d) => { sfx('click'); go(d.v); },
  audio: () => { sfx('click'); audioModal(); },
  sfxtest: () => sfx('pick'),
  play: () => { sfx('click'); startMatch(); },
  simstage: () => { sfx('click'); const r = advance({ others: [] }); refresh(); showWeekSummary({ others: [] }, r.fin, r.msg); },
  seasonend: () => { sfx('click'); showSeasonReview(); },
  offseason: () => { sfx('click'); startOffseason(); },
  newseason: () => beginNewSeason(),
  resign: (d) => resign(d.v),
  letgo: (d) => letGo(d.v),
  sponsor: (d) => { G.sponsor = G.sponsorOffers[+d.v]; G.sponsorOffers = null; addNews(`${userTeam().name} sign a season deal with ${G.sponsor.name}.`); save(); refresh(); sfx('sign'); toast('Sponsor signed'); },
  tactic: (d) => { userTeam().tactic = d.v; save(); sfx('tick'); refresh(); },
  starter: (d) => {
    const t = userTeam(); let s = t.starters.slice();
    if (s.includes(d.v)) { if (t.roster.length <= 3) { sfx('error'); toast('You need 3 starters'); return; } s = s.filter((x) => x !== d.v); toast('Pick a replacement starter'); }
    else { if (s.length >= 3) s.shift(); s.push(d.v); }
    t.starters = s; save(); sfx('select'); refresh();
  },
  release: (d) => {
    const t = userTeam(); if (t.roster.length <= 3) { sfx('error'); return; }
    const p = pById(d.v); const sev = p.salary * 2; G.money -= sev;
    t.roster = t.roster.filter((x) => x.id !== d.v); t.starters = t.starters.filter((x) => x !== d.v); starters(t);
    p.years = 2; G.freeAgents.push(p);
    addNews(`${t.name} release ${p.tag} (severance ${U.money(sev)}).`); save(); sfx('release'); refresh();
  },
  extend: (d) => { const p = pById(d.v); p.salary = salaryFor(p); p.years += 2; save(); sfx('sign'); refresh(); toast(`${p.tag} extended`); },
  sign: (d) => {
    const t = userTeam(), p = G.freeAgents.find((x) => x.id === d.v); if (!p || t.roster.length >= 6) { sfx('error'); return; }
    const fee = signFee(p); if (G.money < fee) { sfx('error'); toast('Not enough budget'); return; }
    G.money -= fee; p.salary = salaryFor(p); p.years = 2;
    G.freeAgents = G.freeAgents.filter((x) => x.id !== p.id); t.roster.push(p); if (t.starters.length < 3) t.starters.push(p.id);
    addNews(`${t.name} sign ${p.tag} (${ovr(p)} OVR).`); save(); sfx('sign'); refresh(); toast(`Signed ${p.tag}`);
  },
  upgrade: (d) => {
    const l = G.facilities[d.v], c = FAC_COST[l + 1]; if (l >= 5 || G.money < c) { sfx('error'); return; }
    G.money -= c; G.facilities[d.v]++; save(); sfx('upgrade'); refresh(); toast(`${FAC[d.v].name} upgraded to Lv ${l + 1}`);
  },
  closemodal: () => { sfx('click'); closeModal(); },
  export: () => {
    sfx('click');
    modal(`<h3 style="font-size:24px">Save code</h3><p class="muted" style="margin-top:0">Paste this into Import on any device to carry your career over.</p>${ta('savecode', 'readonly')}<div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" data-act="copycode">Copy</button><button class="btn primary" data-act="closemodal">Done</button></div>`);
    ($('#savecode') as HTMLTextAreaElement).value = exportCode();
  },
  copycode: () => {
    const el = $('#savecode') as HTMLTextAreaElement; el.select();
    try { navigator.clipboard.writeText(el.value).then(() => { sfx('select'); toast('Copied'); }, () => toast('Select the text and copy it manually')); } catch { toast('Select the text and copy it manually'); }
  },
  import: () => { sfx('click'); modal(`<h3 style="font-size:24px">Import save code</h3>${ta('savein', 'aria-label="Save code"')}<div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn" data-act="closemodal">Cancel</button><button class="btn primary" data-act="doimport">Load</button></div>`); },
  doimport: () => {
    if (importCode(($('#savein') as HTMLTextAreaElement).value)) {
      unlink(); // an imported career is a different career: never overwrite the linked cloud copy
      save(); closeModal(); sfx('fanfare'); go('home'); toast('Save loaded');
      if (acct.user) offerUpload();
    } else { sfx('error'); toast('That code did not work'); }
  },
  wipe: () => { sfx('click'); modal(`<h3 style="font-size:24px">Quit to title?</h3><p class="muted">Your progress stays saved in this browser. From the title you can continue or start over.</p><div class="row" style="justify-content:flex-end"><button class="btn" data-act="closemodal">Cancel</button><button class="btn primary" data-act="totitle">Quit to title</button></div>`); },
  totitle: () => { closeModal(); showTitle(); },
  // accounts
  signin: () => { sfx('click'); signInModal('in'); },
  authtab: (d) => { sfx('tick'); signInModal(d.v as 'in' | 'up'); },
  account: () => { sfx('click'); accountModal(); },
  dologout: () => doLogout(() => { refreshAccountViews(); if (!inGame()) renderMenu(); }),
  uploadlocal: () => uploadLocal().then(() => { refreshAccountViews(); }),
  cloudload: (d) => cloudLoad(d.v, false, openLoaded),
  cloudloadyes: (d) => cloudLoad(d.v, true, openLoaded),
  clouddel: (d) => cloudDelete(d.v, false),
  clouddelyes: (d) => cloudDelete(d.v, true).then(() => { if (!inGame()) renderTitleAccount(); }),
  showconflict: () => conflictModal(),
  keepdevice: () => keep('device', () => {}),
  keepcloud: () => keep('cloud', openLoaded),
  syncnow: () => { syncNow(); closeModal(); toast('Retrying…'); },
  // tutorial and guide
  tutstart: () => { sfx('click'); startMainTour(); },
  tutskip: () => { skipTutorial(); closeModal(); sfx('release'); toast('Tutorial skipped. You can replay it any time from the Guide.'); },
  tutreplay: () => { resetTutorial(); sfx('click'); startMainTour(); },
  tutresettitle: () => { resetTutorial(); sfx('select'); toast('The tutorial will start when you open a career.'); },
  gjump: (d, el) => { const t = document.getElementById('g-' + d.v); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  ...MATCH_ACT,
  ...TITLE_ACT,
};

export function installEvents() {
  document.addEventListener('pointerdown', unlockAudio, { capture: true });
  document.addEventListener('keydown', unlockAudio, { capture: true });
  document.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest('[data-act]') as HTMLButtonElement;
    if (!el || el.disabled || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
    const f = ACT[el.dataset.act]; if (!f) return;
    if (el.tagName === 'A') e.preventDefault();
    f(el.dataset, el);
  });
  document.addEventListener('submit', (e) => {
    const f = e.target as HTMLFormElement;
    if (!f || !f.id) return;
    e.preventDefault();
    if (f.id === 'authForm') submitAuth(f).then((ok) => { if (!ok) return; refreshAccountViews(); offerUpload(() => refreshAccountViews()); });
    else if (f.id === 'pwForm') submitPassword();
    else if (f.id === 'delForm') submitDelete(() => refreshAccountViews());
  });
  document.addEventListener('change', (e) => {
    const el = e.target as HTMLSelectElement;
    if (el.dataset && el.dataset.act === 'trainsel') { G.training[el.dataset.v] = el.value; save(); sfx('tick'); }
    if (el.id === 'volMute') { setAudio({ muted: (el as any).checked }); if (G) { G.sound = !audioState.muted; save(); } renderShell(); if (!audioState.muted) sfx('select'); }
  });
  document.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === 'volMusic' || el.id === 'volSfx') {
      const v = +el.value / 100; ($('#' + el.id + 'Val')).textContent = String(el.value);
      setAudio(el.id === 'volMusic' ? { music: v } : { sfx: v });
      if (el.id === 'volSfx') sfx('tick');
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#modalRoot').innerHTML && !document.querySelector('#modalRoot [data-act=newseason],#modalRoot [data-act=offseason]')) { closeModal(); return; }
    const el = e.target as HTMLElement;
    if ((e.key === 'Enter' || e.key === ' ') && el && el.matches('[tabindex][data-act]') && el.tagName !== 'BUTTON') { e.preventDefault(); el.click(); }
  });
  let lastHover: Element | null = null;
  document.addEventListener('pointerover', (e) => {
    const el = (e.target as HTMLElement).closest('.btn:not([disabled]),.cc,[data-act=nav]');
    if (el && el !== lastHover) sfx('hover');
    lastHover = el;
  });
  let rt = 0;
  window.addEventListener('resize', () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(() => { onResize(); titleResize(); }); });
}
