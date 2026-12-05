// Week summary, season review and offseason dialogs.
import { U } from '../core/util.ts';
import { ovr, salaryFor } from '../game/players.ts';
import { newSeason, runOffseason, seasonReview, type TickResult, type WeekSummary } from '../game/season.ts';
import { G, pById, save, userTeam } from '../game/state.ts';
import { music, sfx } from '../audio/audio.ts';
import { resultRow, go } from './screens.ts';
import { avatar, closeModal, emblem, modal } from './widgets.ts';
import { WEEK, maybeTour } from './tours.ts';

export function showWeekSummary(summary: WeekSummary, fin: TickResult, msg: string) {
  const others = summary.others || [];
  modal(`<h2 style="font-size:34px">${summary.user ? (summary.user.won ? 'A winning week' : 'A tough week') : 'Results are in'}</h2>${msg ? `<p class="gold"><b>${msg}</b></p>` : ''}
    ${others.length ? `<h3 style="font-size:20px;margin-top:12px">Around the league</h3>${others.map((o) => resultRow({ a: o.a, b: o.b, wa: o.w[0], wb: o.w[1] })).join('')}` : ''}
    <h3 style="font-size:20px;margin-top:12px">Training report</h3>${fin.gains.map((g) => `<div class="row" style="justify-content:space-between;margin:4px 0"><span>${U.esc(g.p.tag)}</span><span class="muted">${g.note} · cond ${Math.round(g.p.cond)}%</span></div>`).join('')}
    <h3 style="font-size:20px;margin-top:12px">Finances</h3><div class="row" style="justify-content:space-between"><span>Income ${U.money(fin.income)} · Costs ${U.money(fin.exp)}</span><b class="num ${fin.income - fin.exp >= 0 ? 'good' : 'bad'}" style="font-size:22px">${fin.income - fin.exp >= 0 ? '+' : ''}${U.money(fin.income - fin.exp)}</b></div>
    <div style="margin-top:16px;text-align:right"><button class="btn primary" data-act="closemodal">Continue</button></div>`);
  sfx(fin.income - fin.exp >= 0 ? 'coins' : 'notice');
  maybeTour('week', WEEK);
}
export function showSeasonReview() {
  const r = seasonReview(), pl = r.place;
  if (pl === 1) { music('victory'); sfx('serieswin'); } else sfx('notice');
  modal(`<div style="text-align:center"><div class="muted">Season ${G.season} complete</div><h2 style="font-size:42px" class="gold">${U.esc(r.champion.name)} win the title</h2>
    <div class="row" style="justify-content:center;margin:12px 0">${emblem(r.champion, 84)}</div>
    <p>Your finish: <b class="disp" style="font-size:27px">${pl}${['', 'st', 'nd', 'rd'][pl] || 'th'}</b> · Prize money <b class="gold">${U.money(r.prize)}</b>${r.title ? ` · Sponsor title bonus <b class="gold">${U.money(r.title)}</b>` : ''}</p>
    <p class="muted">Season MVP: <b>${U.esc(r.mvp.p.tag)}</b> (${U.esc(r.mvp.t.name)}) — ${r.mvp.p.stats.mvp} MVP awards, ${r.mvp.p.stats.k} kills</p>
    <button class="btn primary" data-act="offseason">Start the offseason</button></div>`);
}
export function startOffseason() { runOffseason(); music('menu'); showOffseason(); }
export function showOffseason() {
  const t = userTeam();
  const exp = (G.expiring || []).map((id) => t.roster.find((p) => p.id === id)).filter(Boolean);
  modal(`<h2 style="font-size:36px">Offseason</h2>
    ${(G.offLines || []).map((l) => `<p>${U.esc(l)}</p>`).join('')}
    <p><b class="gold">${U.esc(G.patch.notes[0])}</b></p>
    <h3 style="font-size:22px;margin-top:10px">Expiring contracts</h3>
    ${exp.length ? exp.map((p) => `<div class="row" style="justify-content:space-between;margin:8px 0">${avatar(p, 36)}<div style="flex:1"><b>${U.esc(p.tag)}</b> <span class="muted">${ovr(p)} OVR · Age ${p.age}</span></div><button class="btn small" data-act="resign" data-v="${p.id}">Re-sign 2y · ${U.money(salaryFor(p))}/wk</button><button class="btn small danger" data-act="letgo" data-v="${p.id}">Let go</button></div>`).join('') : '<p class="muted">No decisions needed.</p>'}
    <p class="muted">A fresh class of rookies has entered the market. Sponsors will make new offers.</p>
    <div style="text-align:right"><button class="btn primary" data-act="newseason" ${exp.length ? 'disabled' : ''}>Start Season ${G.season + 1}</button></div>`);
}
export function resign(id: string) { const p = pById(id); p.salary = salaryFor(p); p.years = 2; G.expiring = G.expiring.filter((x) => x !== id); save(); sfx('sign'); showOffseason(); }
export function letGo(id: string) { const t = userTeam(), p = pById(id); t.roster = t.roster.filter((x) => x.id !== id); p.years = 2; p.salary = salaryFor(p); G.freeAgents.push(p); G.expiring = G.expiring.filter((x) => x !== id); save(); sfx('release'); showOffseason(); }
export function beginNewSeason() { newSeason(); closeModal(); sfx('fanfare'); go('home'); }
