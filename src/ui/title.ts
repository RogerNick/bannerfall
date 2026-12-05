// Title screen: a live AI exhibition battle behind the menu, plus club creation.
import { U } from '../core/util.ts';
import { Battle } from '../battle/engine.ts';
import { CHAMPS } from '../data/champions.ts';
import { EMBLEMS, TEAM_COLORS, TEAM_NAMES, TACTICS } from '../data/league.ts';
import { genPlayer } from '../game/players.ts';
import { newGame } from '../game/league.ts';
import { G, loadSave, store } from '../game/state.ts';
import { ArenaView } from '../render/arenaView.ts';
import { fitPixi, mountPixi, pixi } from '../render/pixiApp.ts';
import { music, sfx } from '../audio/audio.ts';
import { go } from './screens.ts';
import { showOffseason, startOffseason } from './flow.ts';
import { $, emblem, modal, toast } from './widgets.ts';
import { acct, linked, refreshFromCloud, unlink, uploadCurrent } from '../net/account.ts';
import { conflictModal, renderTitleCloud, titleAccountChip } from './accountUI.ts';
import { guideHTML } from './guide.ts';
import { offerTutorial } from './tours.ts';

export const NG = { color: '#3d8bff', emblem: 'wolf' };
let TV: { b: Battle; view: ArenaView; raf: number; last: number } | null = null;

function demoTeams() {
  const cs = U.shuffle(TEAM_COLORS.slice(0, 8)), names = U.shuffle(TEAM_NAMES.slice()), ems = U.shuffle(EMBLEMS.slice());
  const champs = U.shuffle(CHAMPS.slice());
  const tactics = Object.keys(TACTICS);
  const mk = (i: number) => ({
    name: names[i][0], abbr: names[i][1], color: cs[i], emblem: ems[i], tactic: U.pick(tactics),
    picks: champs.slice(i * 3, i * 3 + 3).map((c) => ({ champ: c.id, player: genPlayer(0.6) })),
  });
  return [mk(0), mk(1)];
}

function startDemo() {
  const app = pixi();
  if (!app) return;
  mountPixi($('#titleStage'));
  const view = new ArenaView(app, { quiet: true, cover: true });
  const b = new Battle(demoTeams() as any);
  // skip the opening walk so the first frame already has champions fighting
  for (let i = 0; i < 60 * 9; i++) { b.step(1 / 60); } b.ev.length = 0;
  view.setBattle(b);
  TV = { b, view, raf: 0, last: performance.now() };
  const tick = (ts: number) => {
    if (!TV) return;
    const dt = Math.min(0.05, (ts - TV.last) / 1000); TV.last = ts;
    for (let i = 0; i < 2; i++) TV.b.step(dt / 2);
    TV.view.consume(TV.b); TV.view.update(dt); TV.view.draw(TV.b); app.render();
    if (TV.b.done) {
      const nb = new Battle(demoTeams() as any);
      for (let i = 0; i < 60 * 6; i++) nb.step(1 / 60); nb.ev.length = 0;
      TV.b = nb; TV.view.setBattle(nb);
    }
    TV.raf = requestAnimationFrame(tick);
  };
  TV.raf = requestAnimationFrame(tick);
}
export function stopDemo() {
  if (!TV) return;
  cancelAnimationFrame(TV.raf); TV.view.destroy(); TV = null;
}
export function titleResize() { if (TV) { fitPixi(); TV.view.resize(); } }

export function showTitle() {
  $('#app').hidden = true;
  $('#title').hidden = false;
  renderMenu();
  if (!TV) startDemo();
  music('menu');
}

let menuShown = false;
export function renderMenu() {
  menuShown = true;
  const raw = store.get();
  let local = '';
  try { const g = raw && JSON.parse(raw); if (g) local = `${g.teams[g.user].name} · Season ${g.season}`; } catch { /* ignore */ }
  $('#titleBox').innerHTML = `<div class="logo">BANNERFALL<small>Arena Manager</small></div>
    <p class="tagline">Build an esports dynasty. Scout players, master the draft, and watch your champions fight for the Crown.</p>
    <div class="menu">${raw ? `<button class="btn primary big" data-act="continue">Continue career<small>${U.esc(local)}</small></button>` : ''}<button class="btn ${raw ? '' : 'primary big'}" data-act="newgame">New career</button><button class="btn" data-act="guidemodal">How to play</button></div>
    <div id="titleCloud"></div>
    <div class="foot">Click anywhere to enable sound · Everything here is generated in your browser</div>`;
  renderTitleAccount();
}
/** Account corner + cloud careers; re-run whenever the sign-in state changes. */
export function renderTitleAccount() {
  if ($('#title').hidden) return;
  let a = document.getElementById('titleAcct');
  if (!a) { a = document.createElement('div'); a.id = 'titleAcct'; $('#title').appendChild(a); }
  a.innerHTML = titleAccountChip();
  if (menuShown && document.getElementById('titleCloud')) renderTitleCloud();
}
export function guideModal() {
  modal(`<div class="row" style="justify-content:space-between;position:sticky;top:-20px;background:inherit;z-index:2;padding:4px 0"><h2 style="font-size:34px">How to play</h2><button class="btn" data-act="closemodal">Close</button></div>${guideHTML(false)}`);
  document.querySelector('#modalRoot .modal')?.classList.add('wide');
}

export function renderNewGame() {
  const nm = $('#ngName') as HTMLInputElement, ab = $('#ngAbbr') as HTMLInputElement;
  const prev = { n: nm ? nm.value : 'Nova Knights', a: ab ? ab.value : 'NVK' };
  const fake = { id: 'ng', name: prev.n, color: NG.color, emblem: NG.emblem };
  $('#titleBox').innerHTML = `<div class="logo" style="font-size:56px">BANNERFALL</div>
    <div class="newgame"><div class="row" style="gap:14px"><div id="ngEmb">${emblem(fake, 56)}</div><div style="flex:1;display:grid;gap:8px"><label>Team name <input type="text" id="ngName" maxlength="24" value="${U.esc(prev.n)}" style="width:100%"></label><label>Short tag (3 letters) <input type="text" id="ngAbbr" maxlength="3" value="${U.esc(prev.a)}" style="width:90px;text-transform:uppercase"></label></div></div>
    <div><b>Team colour</b><div class="swatches" style="margin-top:6px">${TEAM_COLORS.map((c) => `<button data-act="swatch" data-v="${c}" class="${NG.color === c ? 'on' : ''}" style="background:${c};color:${c}" aria-label="Colour ${c}" aria-pressed="${NG.color === c}"></button>`).join('')}</div></div>
    <div><b>Emblem</b><div class="emblems" style="margin-top:6px">${EMBLEMS.map((e) => `<button data-act="emblem" data-v="${e}" class="${NG.emblem === e ? 'on' : ''}" aria-label="${e}" aria-pressed="${NG.emblem === e}">${emblem({ id: 'e' + e, name: e, color: NG.color, emblem: e }, 36)}</button>`).join('')}</div></div>
    <p class="muted" style="margin:0">You start as a small club with a modest roster and ${U.money(800)} budget in an 8-team league.</p>
    ${replaceWarning()}
    <div class="row" style="justify-content:space-between"><button class="btn" data-act="titleback">Back</button><button class="btn primary" data-act="startgame">Found the club</button></div></div>`;
}

function replaceWarning() {
  const raw = store.get(); if (!raw) return acct.user ? '<p class="good" style="margin:0;font-size:14px">This career will be saved to your account automatically.</p>' : '';
  let name = 'your current career'; try { const g = JSON.parse(raw); name = g.teams[g.user].name; } catch { /* ignore */ }
  if (linked()) return `<p class="muted" style="margin:0;font-size:14px">${U.esc(name)} stays safe in your account. This new career will be saved to your account too.</p>`;
  return `<p class="bad" style="margin:0;font-size:14px">This replaces ${U.esc(name)} on this device${acct.user ? '. Save it to your account first from the account button (top right) if you want to keep it.' : '. Sign in first (top right) to keep it in an account.'}</p>`;
}

export function enterGame(isNew = false) {
  stopDemo();
  menuShown = false;
  $('#title').hidden = true; $('#app').hidden = false;
  document.getElementById('titleAcct')?.remove();
  music('menu');
  go('home');
  if (G.phase === 'offseason') showOffseason();
  else if (G.phase === 'review') startOffseason();
  else if (isNew || !G.history.length) offerTutorial();
}
async function continueCareer() {
  if (linked()) {
    const r = await refreshFromCloud();
    if (r === 'cloud') toast('Loaded the newer copy saved from another device');
    if (r === 'conflict') { if (loadSave(store.get())) { enterGame(); conflictModal(); } return; }
  }
  if (loadSave(store.get())) { sfx('fanfare'); enterGame(); } else toast('That save could not be read');
}

export const TITLE_ACT: Record<string, (d: DOMStringMap) => void> = {
  newgame: () => { sfx('click'); renderNewGame(); },
  titleback: () => { sfx('click'); renderMenu(); },
  continue: () => { continueCareer(); },
  guidemodal: () => { sfx('click'); guideModal(); },
  swatch: (d) => { NG.color = d.v; sfx('tick'); renderNewGame(); },
  emblem: (d) => { NG.emblem = d.v; sfx('tick'); renderNewGame(); },
  startgame: () => {
    const n = (($('#ngName') as HTMLInputElement).value || '').trim() || 'Nova Knights';
    let a = (($('#ngAbbr') as HTMLInputElement).value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
    if (!a) a = n.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'NOV';
    // A fresh career replaces the device copy: detach the old cloud link before the
    // first save, so the new career never overwrites the old one in the account.
    unlink();
    newGame(n.slice(0, 24), a, NG.color, NG.emblem);
    sfx('fanfare');
    if (acct.user) uploadCurrent().then((e) => toast(e ? `Not saved to your account: ${e}` : 'Career saved to your account'));
    enterGame(true);
  },
};
