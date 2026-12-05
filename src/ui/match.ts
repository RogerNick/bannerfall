// Match day: draft (bans/picks), live battle with the Pixi renderer, results and series flow.
import { U } from '../core/util.ts';
import { CH, CHAMPS, ROLES } from '../data/champions.ts';
import { TACTICS } from '../data/league.ts';
import { Battle } from '../battle/engine.ts';
import { ovr, starters, topChamps } from '../game/players.ts';
import { DRAFT_SEQ, aiDraftAction, battleTeam, draftTaken, fixColors, nextFixture, recordBattle, type DraftState } from '../game/sim.ts';
import { advance, recordUserSeries } from '../game/season.ts';
import { G, PATCH, userTeam } from '../game/state.ts';
import { ArenaView } from '../render/arenaView.ts';
import { fitPixi, mountPixi, pixi } from '../render/pixiApp.ts';
import { champPortrait } from '../render/sprites.ts';
import { battleSound, music, sfx } from '../audio/audio.ts';
import { go } from './screens.ts';
import { showWeekSummary } from './flow.ts';
import { $, avatar, emblem, roleTag, toast } from './widgets.ts';
import { BATTLE, DRAFT, LINEUP, RESULTS, maybeTour } from './tours.ts';
import { afterTour, wants } from './tutorial.ts';

export let M: any = null;
export let D: (DraftState & { first: number; step: number; slot: number; sel: string | null; role: string; busy: boolean }) | null = null;
let B: Battle = null, VIEW: ArenaView = null, raf = 0, speed = 1, paused = false, lastT = 0, acc = 0, HUD: any = null;
const por = (id: string, s: number, extra = '') => `<img src="${champPortrait(id)}" width="${s}" height="${s}" alt="${CH[id].name}" ${extra}>`;

export function startMatch() {
  const fx = nextFixture(); if (!fx || fx.opp == null) return;
  const t = userTeam(); starters(t);
  M = { ...fx, need: Math.ceil(fx.bo / 2), wins: [0, 0], games: [], gi: 0, tactic: t.tactic };
  $('#match').classList.add('on'); document.body.style.overflow = 'hidden';
  startDraft();
}
export function startDraft() {
  const t = userTeam(), o = G.teams[M.opp];
  const first = (M.gi + (M.home ? 0 : 1)) % 2;
  D = { first, step: 0, bans: [[], []], picks: [[null, null, null], [null, null, null]], players: [starters(t), starters(o)], slot: 0, sel: null, role: 'All', busy: false };
  music('draft');
  renderDraft(); maybeTour('draft', DRAFT); draftNext();
}
export function draftCur() { if (!D || D.step >= DRAFT_SEQ.length) return null; const [s0, k] = DRAFT_SEQ[D.step]; return { side: D.first ? 1 - s0 : s0, kind: k }; }
function draftNext() {
  const cur = draftCur();
  if (!cur) { renderDraft(); sfx('lineup'); maybeTour('lineup', LINEUP); return; }
  if (cur.side === 1) {
    D.busy = true; renderDraft();
    // the rival waits while a tutorial card is on screen
    setTimeout(() => afterTour(() => { if (!D || D.step >= DRAFT_SEQ.length) return; const c = draftCur(); if (!c || c.side !== 1) return; const a = aiDraftAction(D, 1, c.kind); applyDraft(1, c.kind, a); }), 650);
  } else {
    D.busy = false;
    if (cur.kind === 'P') { const e = D.picks[0].findIndex((x) => !x); if (D.picks[0][D.slot]) D.slot = e; }
    renderDraft();
  }
}
function applyDraft(side: number, kind: string, a: { champ: string; slot?: number }) {
  if (kind === 'B') D.bans[side].push(a.champ); else D.picks[side][a.slot] = a.champ;
  sfx(kind === 'B' ? 'ban' : 'pick'); D.step++; D.sel = null; draftNext();
}
export function renderDraft() {
  const t = userTeam(), o = G.teams[M.opp], cur = draftCur(), taken = draftTaken(D);
  const selP = D.players[0][D.slot] || D.players[0][0];
  const showOpp = G.facilities.analyst >= 2;
  const slot = (side: number, i: number) => {
    const p = D.players[side][i], c = D.picks[side][i]; const sel = side === 0 && cur && cur.side === 0 && cur.kind === 'P' && D.slot === i && !c;
    return `<div class="dslot ${side ? 'opp' : ''} ${sel ? 'sel' : ''}" ${side === 0 && !c ? `data-act="dslot" data-v="${i}" tabindex="0"` : ''}><div class="por">${c ? por(c, 58) : avatar(p, 58)}</div><div><b>${U.esc(p.tag)}</b> <span class="muted" style="font-size:12px">${ovr(p)}</span><div style="font-size:13px">${c ? `${CH[c].name} · <span class="muted">mastery ${Math.round(p.mastery[c])}</span>` : side === 0 || showOpp ? `<span class="muted">Comfort: ${topChamps(p, 2).map((x) => CH[x].name).join(', ')}</span>` : '<span class="muted">Picks hidden</span>'}</div></div></div>`;
  };
  const bans = (side: number) => `<div class="bans">${[0, 1].map((i) => (D.bans[side][i] ? `<div title="${CH[D.bans[side][i]].name}">${por(D.bans[side][i], 44)}</div>` : '<div></div>')).join('')}</div>`;
  const track = `<div class="dtrack" aria-hidden="true">${DRAFT_SEQ.map(([, k], i) => `<i class="${k === 'B' ? 'b' : 'p'} ${i < D.step ? 'done' : ''} ${i === D.step ? 'cur' : ''}"></i>`).join('')}</div>`;
  let turn: string;
  if (!cur) turn = '<span class="gold">Draft complete</span>';
  else if (cur.side === 1) turn = `<span style="color:${o.color}">${U.esc(o.abbr)} ${cur.kind === 'B' ? 'banning' : 'picking'}…</span>`;
  else turn = `<span class="gold">Your ${cur.kind === 'B' ? 'ban' : 'pick'}${cur.kind === 'P' ? ' for ' + U.esc(selP.tag) : ''}</span>`;
  const roles = ['All', ...Object.keys(ROLES)];
  const sc = D.sel ? CH[D.sel] : null;
  const center = !cur
    ? `<div class="card glow" style="text-align:center;display:grid;gap:14px;justify-items:center"><h2 style="font-size:34px;text-transform:uppercase">Lineups locked</h2>
      <div class="row lineup" style="justify-content:center">${D.picks[0].map((c) => por(c, 70)).join('')}<span class="vs" style="margin:0 10px">VS</span>${D.picks[1].map((c) => por(c, 70, 'style="transform:scaleX(-1)"')).join('')}</div>
      <div><b>Tactic for this game</b><div class="row" style="justify-content:center;margin-top:6px">${Object.entries(TACTICS).map(([k, v]) => `<button class="btn small ${M.tactic === k ? 'primary' : ''}" data-act="mtactic" data-v="${k}">${v.name}</button>`).join('')}</div><div class="muted" style="font-size:13px;margin-top:4px">${TACTICS[M.tactic].desc}</div></div>
      <button class="btn primary" data-act="dstart" style="min-width:240px">Start battle</button></div>`
    : `<div class="turn">${turn}</div>${track}
      <div class="row" style="justify-content:center;margin:8px 0">${roles.map((r) => `<button class="btn small ${D.role === r ? 'primary' : ''}" data-act="drole" data-v="${r}">${r}</button>`).join('')}</div>
      <div class="cgrid">${CHAMPS.filter((c) => D.role === 'All' || c.role === D.role).map((c) => { const m = Math.round(selP.mastery[c.id]); const pm = PATCH[c.id];
        return `<div class="cc ${taken.has(c.id) ? 'gone' : ''} ${D.sel === c.id ? 'sel' : ''}" style="--rc:${ROLES[c.role].color}" data-act="dchamp" data-v="${c.id}" tabindex="0" role="button" aria-label="${c.name}, ${c.role}, mastery ${m}"><span class="m" style="color:${m >= 70 ? 'var(--gold)' : m >= 45 ? '#cfd7ff' : 'var(--mute)'}" title="${U.esc(selP.tag)} mastery">${m}</span>${por(c.id, 66, 'alt=""')}<b>${c.name}${pm ? (pm.atk * pm.hp >= 1 ? ' <span class="good">▲</span>' : ' <span class="bad">▼</span>') : ''}</b><span class="rl" style="color:${ROLES[c.role].color}">${c.role}</span></div>`; }).join('')}</div>
      <div class="card" style="margin-top:10px;min-height:124px">${sc ? `<div class="cdet">${por(sc.id, 72)}<div><div class="row"><h3 style="font-size:25px">${sc.name}</h3>${roleTag(sc.role)}<span class="muted" style="font-size:13px">HP ${sc.hp} · ATK ${sc.atk} · Range ${sc.range}</span></div><div style="font-size:14px;margin-top:4px"><b class="gold">${sc.skill.name}:</b> ${sc.skill.desc}<br><b style="color:#ff9ad5">${sc.ult.name}:</b> ${sc.ult.desc}</div></div></div>` : '<p class="muted" style="margin:0">Select a champion to see its abilities. The number on each card is your selected player\'s mastery.</p>'}
        <div class="row" style="margin-top:10px;justify-content:flex-end"><button class="btn" data-act="dauto" ${!cur || cur.side !== 0 ? 'disabled' : ''}>Let assistant choose</button><button class="btn primary" data-act="dlock" ${!cur || cur.side !== 0 || !D.sel ? 'disabled' : ''}>Lock in ${cur && cur.kind === 'B' ? 'ban' : 'pick'}</button></div></div>`;
  $('#mwrap').innerHTML = `${matchHeader()}
    <div class="draft"><div class="dslots"><b style="color:${t.color}" class="disp">${U.esc(t.name)}</b>${[0, 1, 2].map((i) => slot(0, i)).join('')}<span class="muted" style="font-size:13px">Bans</span>${bans(0)}</div>
    <div class="center">${center}</div>
    <div class="dslots"><b style="color:${o.color};text-align:right" class="disp">${U.esc(o.name)}</b>${[0, 1, 2].map((i) => slot(1, i)).join('')}<span class="muted" style="font-size:13px">Bans</span>${bans(1)}</div></div>`;
}
function matchHeader(live?: boolean, sub = 'Draft') {
  const t = userTeam(), o = G.teams[M.opp];
  const pips = (n: number) => `<div class="pips">${Array.from({ length: M.need }, (_, i) => `<i class="${i < n ? 'w' : ''}"></i>`).join('')}</div>`;
  return `<div class="scorebar"><div class="side"><span class="em">${emblem(t, 42)}</span><div><div class="tn">${U.esc(t.name)}</div>${pips(M.wins[0])}</div></div>
    <div class="row" style="gap:14px;justify-content:center">${live ? `<span class="big" id="sA" style="color:${B.teams[0].color}">0</span><div class="clock"><div class="t" id="clk">1:00</div><div class="s">${M.label} · Game ${M.gi + 1}</div></div><span class="big" id="sB" style="color:${B.teams[1].color}">0</span>` : `<div class="clock"><div class="t">${sub === 'Draft' ? `GAME ${M.gi + 1}` : `${M.wins[0]} – ${M.wins[1]}`}</div><div class="s">${M.label} · Bo${M.bo} · ${sub}</div></div>`}</div>
    <div class="side r"><div><div class="tn">${U.esc(o.name)}</div><div style="display:flex;justify-content:flex-end">${pips(M.wins[1])}</div></div><span class="em">${emblem(o, 42)}</span></div></div>`;
}

export function startBattle() {
  const t = userTeam(), o = G.teams[M.opp];
  const A: any = battleTeam(t, D.picks[0], D.players[0], M.tactic), Bt: any = battleTeam(o, D.picks[1], D.players[1]);
  A.emblem = t.emblem; Bt.emblem = o.emblem;
  fixColors(A, Bt);
  B = new Battle([A, Bt], { decider: M.wins[0] === M.need - 1 && M.wins[1] === M.need - 1 });
  M.shown = false; paused = false;
  const card = (u: any) => `<div class="pc" id="pc${u.id}">${por(u.c.id, 44)}<div><div class="nm">${U.esc(u.p.tag)} <span class="muted" style="font-weight:500;font-size:12px">${u.c.name}</span></div><div class="bar"><i style="width:100%;background:${B.teams[u.team].color}"></i></div><div class="row" style="justify-content:space-between;gap:4px"><span class="kda">0/0/0</span><span class="cds"><span title="Skill">S</span><span title="Ultimate">U</span></span></div></div><div class="resp" hidden></div></div>`;
  $('#mwrap').innerHTML = `${matchHeader(true)}
    <div class="stage"><div class="pixi-host" id="stageHost"></div><div class="feed" id="feed"></div><div class="ultb" id="ultb"></div><div id="ovl"></div></div>
    <div class="pcards"><div class="pcol">${B.units.filter((u) => u.team === 0).map(card).join('')}</div>
    <div class="ctrls"><div class="speed">${[1, 2, 4].map((s) => `<button class="btn small ${speed === s ? 'on' : ''}" data-act="speed" data-v="${s}">${s}×</button>`).join('')}</div><div class="row" style="gap:4px"><button class="btn small" data-act="pause" id="pauseBtn">Pause</button><button class="btn small" data-act="skip">Skip</button></div></div>
    <div class="pcol">${B.units.filter((u) => u.team === 1).map(card).join('')}</div></div>`;
  const app = pixi();
  mountPixi($('#stageHost'));
  VIEW = new ArenaView(app, { sound: (k, e) => battleSound(k, e, { speed }) });
  VIEW.setBattle(B);
  HUD = { sA: $('#sA'), sB: $('#sB'), clk: $('#clk'), feed: $('#feed'), ultb: $('#ultb'), feedN: -1, banner: null, cards: B.units.map((u) => { const el = $('#pc' + u.id); return { u, el, hp: el.querySelector('.bar i') as HTMLElement, kda: el.querySelector('.kda'), cd: el.querySelectorAll('.cds span'), resp: el.querySelector('.resp') as HTMLElement }; }) };
  music('battle'); sfx('fight');
  cancelAnimationFrame(raf); lastT = performance.now(); acc = 0; raf = requestAnimationFrame(loop);
  if (wants('battle')) { paused = true; maybeTour('battle', BATTLE, () => { paused = false; document.getElementById('tutCrown')?.remove(); }); }
}
function loop(ts: number) {
  if (!B || !VIEW) return;
  const dt = Math.min(0.1, Math.max(0, (ts - lastT) / 1000)); lastT = ts;
  if (!paused) {
    acc += dt * speed; let n = 0;
    while (acc >= 1 / 60 && n < 30) { B.step(1 / 60); acc -= 1 / 60; n++; }
    VIEW.consume(B); VIEW.update(dt * speed);
  }
  VIEW.draw(B); pixi().render(); updHud();
  if (B.done && !M.shown) { M.shown = true; setTimeout(endGame, 1300); }
  raf = requestAnimationFrame(loop);
}
function updHud() {
  const H = HUD; if (!H) return;
  H.sA.textContent = B.score[0]; H.sB.textContent = B.score[1];
  if (B.ot) { H.clk.textContent = 'OT ' + Math.floor(B.otTime) + 's'; H.clk.style.color = 'var(--bad)'; }
  else { const r = Math.max(0, Math.ceil(B.len - B.t)); H.clk.textContent = Math.floor(r / 60) + ':' + String(r % 60).padStart(2, '0'); }
  for (const c of H.cards) {
    const u = c.u; c.hp.style.width = (u.hp / u.maxHp) * 100 + '%';
    c.kda.textContent = `${u.stats.k}/${u.stats.d}/${u.stats.a}`;
    c.el.classList.toggle('dead', u.dead);
    c.resp.hidden = !u.dead; if (u.dead) c.resp.textContent = Math.ceil(u.resp);
    c.cd[0].classList.toggle('rdy', u.sk <= 0); c.cd[1].classList.toggle('rdy', u.ul <= 0);
  }
  const fk = B.feed.length ? B.feed[B.feed.length - 1].t : 0;
  if (fk !== H.feedN) {
    H.feedN = fk;
    H.feed.innerHTML = B.feed.slice(-5).map((f) => (f.crown != null ? `<div><b style="color:${B.teams[f.crown].color}">${U.esc(B.teams[f.crown].abbr)}</b> captured the Crown 👑</div>` : `<div>${por(f.killer.c.id, 22, 'alt=""')}<b style="color:${B.teams[f.killer.team].color}">${U.esc(f.killer.p.tag)}</b> ⚔ <b style="color:${B.teams[f.victim.team].color}">${U.esc(f.victim.p.tag)}</b>${por(f.victim.c.id, 22, 'alt=""')}</div>`)).join('');
  }
  if (VIEW.banner !== H.banner) {
    H.banner = VIEW.banner; const bn = VIEW.banner;
    if (!bn) { H.ultb.innerHTML = ''; H.ultb.className = 'ultb'; }
    else { H.ultb.className = 'ultb ' + (bn.center ? 'top' : 'side' + bn.team); H.ultb.innerHTML = `<div style="color:${bn.col}">${bn.champ ? por(bn.champ, 40, 'alt=""') : ''}<span>${U.esc(bn.s)}${bn.who ? `<small>${U.esc(bn.who)}</small>` : ''}</span></div>`; }
  }
}
export function setSpeed(s: number) { speed = s; document.querySelectorAll('[data-act=speed]').forEach((b: HTMLElement) => b.classList.toggle('on', +b.dataset.v === s)); }
export function togglePause() { paused = !paused; $('#pauseBtn').textContent = paused ? 'Resume' : 'Pause'; }
export function skipBattle() { if (!B || B.done) return; while (!B.done) { B.step(1 / 30); B.ev.length = 0; } VIEW.consume(B); }
function endGame() {
  const r = recordBattle(B, D);
  const won = r.winner === 0; M.wins[r.winner]++;
  M.games.push({ score: r.score, winner: r.winner });
  const over = M.wins[0] >= M.need || M.wins[1] >= M.need;
  const row = (u: any) => `<tr><td><div class="row" style="gap:6px">${por(u.c.id, 28, 'style="border-radius:7px"')}${U.esc(u.p.tag)}${u === r.mvp ? ' <span class="tag gold">MVP</span>' : ''}</div></td><td class="n">${u.stats.k}/${u.stats.d}/${u.stats.a}</td><td class="n">${Math.round(u.stats.dmg)}</td><td class="n">${Math.round(u.stats.heal)}</td></tr>`;
  const tbl = (side: number) => `<table><tr><th style="color:${B.teams[side].color}">${U.esc(B.teams[side].abbr)}</th><th class="n">KDA</th><th class="n">Dmg</th><th class="n">Heal</th></tr>${r.units.filter((u) => u.team === side).map(row).join('')}</table>`;
  $('#ovl').innerHTML = `<div class="overlay"><div class="result card" style="background:rgba(16,21,42,.94)">
    <div class="muted">Game ${M.gi + 1} · ${r.score[0]} – ${r.score[1]}${r.time > 60.2 ? ' · overtime' : ''} · Crowns ${r.crowns[0]}–${r.crowns[1]}</div>
    <h2 class="${won ? 'gold' : 'bad'}">${won ? 'VICTORY' : 'DEFEAT'}</h2>
    <div class="muted" style="margin-bottom:10px">Series ${M.wins[0]} – ${M.wins[1]}</div>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(250px,1fr));text-align:left">${tbl(0)}${tbl(1)}</div>
    <div style="margin-top:14px"><button class="btn primary" data-act="${over ? 'seriesend' : 'nextgame'}">${over ? 'Series results' : 'Next game · draft'}</button></div></div></div>`;
  maybeTour('results', RESULTS);
  if (won) { VIEW.celebrate(B.teams[0].color); music('victory'); toast(`${r.mvp.p.tag} takes MVP on ${r.mvp.c.name}`); }
  else music('defeat');
}
export function stopBattle() { cancelAnimationFrame(raf); raf = 0; if (VIEW) VIEW.destroy(); VIEW = null; B = null; HUD = null; }
export function nextGame() { stopBattle(); M.gi++; startDraft(); }
export function seriesEnd() {
  stopBattle();
  const won = M.wins[0] > M.wins[1];
  $('#mwrap').innerHTML = `${matchHeader(false, 'Final')}<div class="card glow" style="text-align:center;margin-top:16px;padding:34px;animation:rise .4s"><div class="muted" style="text-transform:uppercase;letter-spacing:.1em">${M.label}</div><h2 style="font-size:clamp(46px,8vw,86px)" class="${won ? 'gold' : 'bad'}">${won ? 'SERIES WON' : 'SERIES LOST'}</h2><div class="disp" style="font-size:48px">${M.wins[0]} – ${M.wins[1]}</div>
    <div class="row" style="justify-content:center;margin:12px 0">${M.games.map((g, i) => `<span class="tag ${g.winner === 0 ? 'gold' : 'muted'}">G${i + 1} ${g.score[0]}–${g.score[1]}</span>`).join('')}</div>
    <button class="btn primary" data-act="finishmatch">Continue</button></div>`;
  music(won ? 'victory' : 'defeat');
  sfx(won ? 'serieswin' : 'serieslose');
}
export function finishMatch() {
  const summary = recordUserSeries(M);
  M = null; D = null;
  $('#match').classList.remove('on'); document.body.style.overflow = '';
  const { fin, msg } = advance(summary);
  music('menu');
  go('home');
  showWeekSummary(summary, fin, msg);
}
/** Close match day without recording anything (used when another career is loaded). */
export function abortMatch() {
  if (!M && !$('#match').classList.contains('on')) return;
  stopBattle(); M = null; D = null;
  $('#match').classList.remove('on'); document.body.style.overflow = '';
}
export function onResize() { if (VIEW) { fitPixi(); VIEW.resize(); } }
// draft actions
export const MATCH_ACT: Record<string, (d: DOMStringMap) => void> = {
  dslot: (d) => { D.slot = +d.v; sfx('tick'); renderDraft(); },
  drole: (d) => { D.role = d.v; sfx('tick'); renderDraft(); },
  dchamp: (d) => { D.sel = d.v; sfx('select'); renderDraft(); },
  dlock: () => {
    const cur = draftCur(); if (!cur || cur.side !== 0 || !D.sel || draftTaken(D).has(D.sel)) return;
    if (cur.kind === 'P') { let s = D.slot; if (D.picks[0][s]) s = D.picks[0].findIndex((x) => !x); applyDraft(0, 'P', { champ: D.sel, slot: s }); const e = D.picks[0].findIndex((x) => !x); if (e >= 0) D.slot = e; }
    else applyDraft(0, 'B', { champ: D.sel });
  },
  dauto: () => { const cur = draftCur(); if (!cur || cur.side !== 0) return; const a = aiDraftAction(D, 0, cur.kind); applyDraft(0, cur.kind, a); const e = D.picks[0].findIndex((x) => !x); if (e >= 0) D.slot = e; },
  mtactic: (d) => { M.tactic = d.v; sfx('tick'); renderDraft(); },
  dstart: () => startBattle(),
  speed: (d) => setSpeed(+d.v),
  pause: () => togglePause(),
  skip: () => skipBattle(),
  nextgame: () => nextGame(),
  seriesend: () => seriesEnd(),
  finishmatch: () => finishMatch(),
};
