// Week, playoff, season-end and offseason progression (pure logic; UI shows the results).
import { U } from '../core/util.ts';
import { CH, CHAMPS } from '../data/champions.ts';
import { REG_WEEKS, TACTICS } from '../data/league.ts';
import { addNews, makeSchedule, offerSponsors, resetChampStats, standings, weekLabel, weeklyCosts, weeklyIncome } from './league.ts';
import { autoStarters, autoStartersKeep, genFA, ovr, salaryFor, starters } from './players.ts';
import { applySeries, simSeries } from './sim.ts';
import { G, save, setPatch, userTeam, type Player } from './state.ts';

export interface WeekSummary { user?: { opp: number; w: number[]; won: boolean; kind: string }; others: { a: number; b: number; w: number[]; star: any }[] }
export interface TickResult { gains: { p: Player; note: string }[]; income: number; exp: number }

export function weeklyTick(userWon: boolean): TickResult {
  const t = userTeam(), lv = G.facilities.training, rec = 8 + G.facilities.recovery * 4;
  const gains = [];
  for (const p of t.roster) {
    const f = G.training[p.id] || 'bal';
    const potF = U.clamp((p.pot - ovr(p)) / 15, 0.05, 1.4), ageF = p.age <= 21 ? 1.2 : p.age <= 25 ? 1 : p.age <= 28 ? 0.65 : 0.35;
    const prod = p.trait === 'Prodigy' ? 1.4 : 1, condF = p.cond < 40 ? 0.5 : 1;
    const g = 1.5 * (1 + 0.3 * (lv - 1)) * potF * ageF * prod * condF * U.rnd(0.6, 1.4);
    const a0 = p.atk, d0 = p.def;
    let note = '';
    if (f === 'atk') p.atk += g;
    else if (f === 'def') p.def += g;
    else if (f === 'bal') { p.atk += g * 0.55; p.def += g * 0.55; }
    else if (f.startsWith('c:')) { const c = f.slice(2), m0 = p.mastery[c]; p.mastery[c] = Math.min(100, p.mastery[c] + (5 + 2 * lv) * U.rnd(0.7, 1.3) * prod * condF); note = `${CH[c].name} +${Math.round(p.mastery[c] - m0)}`; }
    p.atk = Math.min(99, p.atk); p.def = Math.min(99, p.def);
    if (f === 'rest') { p.cond += 25; note = 'Rested'; } else p.cond -= p.trait === 'Ironman' ? 3 : 6;
    p.cond = U.clamp(p.cond + rec, 5, 100);
    if (!note) note = `ATK +${(p.atk - a0).toFixed(1)} · DEF +${(p.def - d0).toFixed(1)}`;
    p.lastGain = note;
    gains.push({ p, note });
  }
  for (const tm of G.teams) if (!tm.user) {
    for (const p of tm.roster) { const potF = U.clamp((p.pot - ovr(p)) / 15, 0.05, 1.4); p.atk = Math.min(99, p.atk + U.rnd(0, 1.1) * potF); p.def = Math.min(99, p.def + U.rnd(0, 1.1) * potF); p.cond = Math.min(100, p.cond + 22); }
    autoStarters(tm);
  }
  for (const p of G.freeAgents) p.cond = 100;
  // finances
  const inc = weeklyIncome(), cost = weeklyCosts();
  const bonus = userWon && G.sponsor ? G.sponsor.win : 0;
  const income = inc.sponsor + inc.fans + bonus, exp = cost.salaries + cost.upkeep;
  G.money += income - exp;
  G.finance.push({ when: `S${G.season} ${weekLabel(true)}`, inc: income, exp });
  if (G.finance.length > 40) G.finance.shift();
  const fg = 1 + 0.2 * (G.facilities.arena - 1);
  G.fans = Math.max(500, Math.round(G.fans + (userWon ? 380 * fg : -140)));
  // market churn
  G.freeAgents = U.shuffle(G.freeAgents);
  G.freeAgents.splice(0, 3);
  for (let i = 0; i < 3; i++) G.freeAgents.push(genFA(Math.random() < 0.3));
  if (G.money < 0) addNews(`Warning: ${t.name} are in debt (${U.money(G.money)}). Cut salaries or win to recover.`, 'big');
  return { gains, income, exp };
}

/** Record the user's finished series and simulate the rest of the round. */
export function recordUserSeries(M: { kind: string; opp: number; home: boolean; label: string; idx?: number; wins: number[] }): WeekSummary {
  const u = G.user, w = M.wins.slice(), won = w[0] > w[1];
  starters(userTeam()).forEach((p) => (p.cond = Math.max(10, p.cond - (p.trait === 'Ironman' ? 5 : 10))));
  const kind = M.kind, opp = M.opp;
  const fxA = M.home ? [u, opp] : [opp, u], wA = M.home ? w : [w[1], w[0]];
  const summary: WeekSummary = { user: { opp, w, won, kind }, others: [] };
  if (kind === 'regular') {
    applySeries(fxA[0], fxA[1], wA, 'regular', G.week);
    for (const pr of G.schedule[G.week]) {
      if (pr.includes(u)) continue;
      const r = simSeries(pr[0], pr[1], 3);
      applySeries(pr[0], pr[1], r.w, 'regular', G.week);
      summary.others.push({ a: pr[0], b: pr[1], w: r.w, star: r.star });
    }
  } else if (kind === 'semi') {
    G.playoffs.semiRes[M.idx] = { winner: won ? u : opp, score: M.home ? w : [w[1], w[0]] };
    applySeries(fxA[0], fxA[1], wA, 'semi', 100);
  } else if (kind === 'final') {
    G.playoffs.finalRes = { winner: won ? u : opp, score: M.home ? w : [w[1], w[0]] };
    applySeries(fxA[0], fxA[1], wA, 'final', 101);
  }
  addNews(`${userTeam().name} ${won ? 'beat' : 'lost to'} ${G.teams[opp].name} ${w[0]}–${w[1]} (${M.label}).`, won ? 'big' : '');
  return summary;
}

/** End-of-week processing. Returns training/finance report and an optional headline. */
export function advance(summary: WeekSummary): { fin: TickResult; msg: string } {
  const fin = weeklyTick(summary.user ? summary.user.won : false);
  let msg = '';
  if (G.phase === 'regular') {
    for (const o of summary.others) {
      const A = G.teams[o.a], Bt = G.teams[o.b];
      addNews(`${o.w[0] > o.w[1] ? A.name : Bt.name} beat ${o.w[0] > o.w[1] ? Bt.name : A.name} ${Math.max(...o.w)}–${Math.min(...o.w)}.`);
      if (o.star) addNews(`${o.star.name} (${o.star.team}) goes off for ${o.star.k} kills on ${o.star.champ}.`);
    }
    G.week++;
    if (G.week >= REG_WEEKS) { startPlayoffs(); msg = 'The regular season is over — playoffs are set!'; }
  } else if (G.phase === 'playoffs') {
    progressPlayoffs();
  }
  save();
  return { fin, msg };
}
export function startPlayoffs() {
  const st = standings();
  G.phase = 'playoffs';
  G.playoffs = { semis: [[st[0].id, st[3].id], [st[1].id, st[2].id]], semiRes: [null, null], final: null, finalRes: null, champion: null, stage: 'semis', seeds: st.map((t) => t.id) };
  addNews(`Playoffs: ${st[0].name} vs ${st[3].name} and ${st[1].name} vs ${st[2].name}. Winners meet in a best-of-5 Grand Final.`, 'big');
}
export function progressPlayoffs() {
  const po = G.playoffs;
  if (po.stage === 'semis') {
    po.semis.forEach((s, i) => {
      if (!po.semiRes[i]) {
        const r = simSeries(s[0], s[1], 3);
        po.semiRes[i] = { winner: r.w[0] > r.w[1] ? s[0] : s[1], score: r.w };
        applySeries(s[0], s[1], r.w, 'semi', 100);
        addNews(`Semifinal: ${G.teams[po.semiRes[i].winner].name} advance ${Math.max(...r.w)}–${Math.min(...r.w)}.`, 'big');
      }
    });
    po.final = [po.semiRes[0].winner, po.semiRes[1].winner];
    po.stage = 'final';
    addNews(`Grand Final set: ${G.teams[po.final[0]].name} vs ${G.teams[po.final[1]].name}!`, 'big');
  } else if (po.stage === 'final') {
    if (!po.finalRes) {
      const r = simSeries(po.final[0], po.final[1], 5);
      po.finalRes = { winner: r.w[0] > r.w[1] ? po.final[0] : po.final[1], score: r.w };
      applySeries(po.final[0], po.final[1], r.w, 'final', 101);
    }
    po.champion = po.finalRes.winner;
    po.stage = 'done';
    G.phase = 'done';
    addNews(`${G.teams[po.champion].name} are the Season ${G.season} champions!`, 'big');
  }
}
export function finalPlaces() {
  const po = G.playoffs, st = standings().map((t) => t.id), place: Record<number, number> = {};
  place[po.champion] = 1;
  place[po.final.find((x) => x !== po.champion)] = 2;
  po.semis.forEach((s, i) => { const l = s.find((x) => x !== po.semiRes[i].winner); place[l] = 3; });
  let n = 5;
  st.forEach((id) => { if (!place[id]) place[id] = n++; });
  return place;
}
export function seasonReview() {
  const place = finalPlaces(), u = G.user, pl = place[u];
  const prize = [0, 500, 320, 200, 200, 120, 100, 90, 80][pl];
  const title = pl === 1 && G.sponsor ? G.sponsor.title : 0;
  G.money += prize + title;
  if (pl === 1) { G.fans += 3000; userTeam().roster.forEach((p) => p.career.titles++); }
  const allP = G.teams.flatMap((t) => t.roster.map((p) => ({ p, t })));
  const mvp = allP.sort((a, b) => b.p.stats.mvp - a.p.stats.mvp || b.p.stats.k - a.p.stats.k)[0];
  G.history.push({ season: G.season, champ: G.teams[G.playoffs.champion].name, place: pl });
  G.phase = 'review';
  save();
  return { place: pl, prize, title, mvp, champion: G.teams[G.playoffs.champion] };
}
export function runOffseason() {
  const lines: string[] = [], expiring: string[] = [];
  for (const tm of G.teams) {
    for (const p of tm.roster.slice()) {
      p.age++;
      const dec = p.age >= 27 ? U.rnd(0, 1.6) * (p.age - 26) : 0, grow = p.age <= 23 ? U.rnd(0, 3) * U.clamp((p.pot - ovr(p)) / 15, 0, 1.3) : 0;
      p.atk = U.clamp(p.atk + grow - dec, 20, 99); p.def = U.clamp(p.def + grow - dec, 20, 99);
      p.stats = { k: 0, d: 0, a: 0, games: 0, mvp: 0, dmg: 0 }; p.cond = 100; p.years--;
      if (p.age >= 30 && Math.random() < (p.age - 29) * 0.22) {
        tm.roster.splice(tm.roster.indexOf(p), 1);
        if (tm.user) lines.push(`${p.tag} has retired after a ${p.career.games}-game career.`);
        continue;
      }
      if (p.years <= 0) {
        if (tm.user) expiring.push(p.id);
        else if (Math.random() < 0.72) { p.years = U.ri(1, 3); p.salary = salaryFor(p); }
        else { tm.roster.splice(tm.roster.indexOf(p), 1); p.years = 2; p.salary = salaryFor(p); G.freeAgents.push(p); }
      }
    }
  }
  G.freeAgents.forEach((p) => { p.age++; });
  G.freeAgents = G.freeAgents.filter((p) => p.age < 32);
  for (let i = 0; i < 8; i++) G.freeAgents.push(genFA(true));
  for (let i = 0; i < 4; i++) G.freeAgents.push(genFA());
  for (const tm of G.teams) if (!tm.user) {
    while (tm.roster.length < 4) {
      G.freeAgents.sort((a, b) => ovr(b) - ovr(a));
      const pick = G.freeAgents.splice(Math.random() < 0.5 ? 0 : U.ri(0, 4), 1)[0];
      pick.years = U.ri(1, 3);
      tm.roster.push(pick);
    }
    autoStarters(tm);
    if (Math.random() < 0.3) tm.tactic = U.pick(Object.keys(TACTICS));
  }
  // balance patch
  const mods = {}, notes = [];
  U.shuffle(CHAMPS).slice(0, 5).forEach((c, i) => {
    const buff = i % 2 === 0;
    const f = buff ? U.rnd(1.05, 1.1) : U.rnd(0.9, 0.95);
    const stat = Math.random() < 0.5 ? 'atk' : 'hp';
    mods[c.id] = { hp: 1, atk: 1 };
    mods[c.id][stat] = +f.toFixed(3);
    notes.push(`${c.name} ${stat === 'atk' ? 'attack' : 'health'} ${buff ? '+' : ''}${Math.round((f - 1) * 100)}%`);
  });
  G.patch = { mods, notes: [`Patch ${G.season + 1}.0: ` + notes.join(', ')] };
  setPatch(mods);
  G.expiring = expiring;
  G.offLines = lines;
  G.phase = 'offseason';
  save();
}
export function newSeason() {
  const t = userTeam();
  while (t.roster.length < 3) { const p = genFA(); p.years = 2; t.roster.push(p); addNews(`The league assigned ${p.tag} to fill your roster.`); }
  G.season++; G.week = 0; G.phase = 'regular'; G.playoffs = null; G.schedule = makeSchedule(8); G.sponsor = null;
  offerSponsors();
  G.teams.forEach((tm) => { tm.w = tm.l = tm.gw = tm.gl = 0; });
  resetChampStats();
  G.expiring = [];
  autoStartersKeep(t);
  addNews(`Season ${G.season} begins! ${G.patch.notes[0]}`, 'big');
  save();
}
