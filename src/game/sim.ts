// Draft AI, fixtures and headless series simulation (pure logic).
import { U, hueOf } from '../core/util.ts';
import { CH, CHAMPS } from '../data/champions.ts';
import { Battle, type BattleTeam } from '../battle/engine.ts';
import { starters } from './players.ts';
import { G, PATCH, type Player, type Team } from './state.ts';

export const DRAFT_SEQ: [number, 'B' | 'P'][] = [[0, 'B'], [1, 'B'], [0, 'B'], [1, 'B'], [0, 'P'], [1, 'P'], [1, 'P'], [0, 'P'], [0, 'P'], [1, 'P']];
export interface DraftState { bans: string[][]; picks: (string | null)[][]; players: Player[][]; [k: string]: any }

export function nextFixture(): any {
  const u = G.user;
  if (G.phase === 'regular') {
    const pair = G.schedule[G.week].find((p) => p.includes(u));
    return { opp: pair[0] === u ? pair[1] : pair[0], bo: 3, kind: 'regular', label: `Week ${G.week + 1}`, home: pair[0] === u };
  }
  if (G.phase === 'playoffs') {
    const po = G.playoffs;
    if (po.stage === 'semis') {
      const i = po.semis.findIndex((s) => s.includes(u));
      if (i >= 0 && !po.semiRes[i]) { const s = po.semis[i]; return { opp: s[0] === u ? s[1] : s[0], bo: 3, kind: 'semi', label: 'Playoff semifinal', home: s[0] === u, idx: i }; }
      return { sim: true, label: 'Semifinals', why: 'did not make the playoffs this season.' };
    }
    if (po.stage === 'final') {
      if (po.final.includes(u)) return { opp: po.final[0] === u ? po.final[1] : po.final[0], bo: 5, kind: 'final', label: 'GRAND FINAL', home: po.final[0] === u };
      return { sim: true, label: 'Grand Final', why: 'are out — watch the results come in.' };
    }
  }
  return null;
}

export function metaScore(c: string) {
  const s = G.champStats[c], pm = PATCH[c];
  const wr = s ? (s.win + 6) / (s.games + 12) : 0.5;
  return (wr - 0.5) * 1.2 + (pm ? pm.atk - 1 + (pm.hp - 1) * 0.6 : 0);
}
export function draftTaken(D: DraftState) { return new Set([...D.bans[0], ...D.bans[1], ...D.picks[0], ...D.picks[1]].filter(Boolean)); }
export function aiDraftAction(D: DraftState, side: number, kind: string): { champ: string; slot?: number } {
  const taken = draftTaken(D), avail = CHAMPS.filter((c) => !taken.has(c.id));
  if (kind === 'B') {
    const opp = D.players[1 - side];
    let best = null, bs = -1e9;
    for (const c of avail) { const m = Math.max(...opp.map((p) => p.mastery[c.id])) / 100; const s = m * 0.8 + metaScore(c.id) + Math.random() * 0.2; if (s > bs) { bs = s; best = c.id; } }
    return { champ: best };
  }
  const mine = D.picks[side], roles = mine.filter(Boolean).map((id) => CH[id].role);
  const front = roles.some((r) => r === 'Tank' || r === 'Fighter');
  let best = null, bs = -1e9;
  mine.forEach((pk, slot) => {
    if (pk) return;
    const p = D.players[side][slot];
    for (const c of avail) {
      let s = p.mastery[c.id] / 100 + metaScore(c.id) * 0.8 + Math.random() * 0.18;
      if (roles.includes(c.role)) s -= 0.3;
      if (!front && (c.role === 'Tank' || c.role === 'Fighter')) s += 0.12;
      if (roles.length === 2 && !front && !(c.role === 'Tank' || c.role === 'Fighter')) s -= 0.25;
      if (s > bs) { bs = s; best = { champ: c.id, slot }; }
    }
  });
  return best;
}
export function aiTeamBonus(t: Team) { return t.user ? 1 + (G.facilities.analyst - 1) * 0.01 : 1 + Math.min(4, Math.floor(G.season / 2)) * 0.01; }
export function battleTeam(t: Team, picks: string[], players: Player[], tactic?: string): BattleTeam {
  return { name: t.name, abbr: t.abbr, color: t.color, tactic: tactic || t.tactic, bonus: aiTeamBonus(t), picks: picks.map((c, i) => ({ champ: c, player: players[i] })) };
}
export function fixColors(a: { color: string }, b: { color: string }) {
  const h1 = hueOf(a.color), h2 = hueOf(b.color);
  const dh = h1 < 0 || h2 < 0 ? (h1 === h2 ? 0 : 180) : Math.min(Math.abs(h1 - h2), 360 - Math.abs(h1 - h2));
  if (dh < 50) {
    const opts = ['#ff3d5a', '#ffc531', '#3d8bff', '#2ee6a6', '#a970ff'];
    b.color = opts.map((c) => [c, Math.min(Math.abs(hueOf(c) - h1), 360 - Math.abs(hueOf(c) - h1))] as [string, number]).sort((x, y) => y[1] - x[1])[0][0];
  }
}
export function recordBattle(b: Battle, draft?: DraftState) {
  const r = b.result();
  for (const u of b.units) {
    const p = u.p, s = u.stats;
    p.stats.k += s.k; p.stats.d += s.d; p.stats.a += s.a; p.stats.games++; p.stats.dmg += Math.round(s.dmg);
    p.career.k += s.k; p.career.d += s.d; p.career.a += s.a; p.career.games++;
    if (u === r.mvp) { p.stats.mvp++; p.career.mvp++; }
    p.mastery[u.c.id] = Math.min(100, p.mastery[u.c.id] + 1.5);
    const cs = G.champStats[u.c.id]; cs.games++; if (u.team === r.winner) cs.win++;
  }
  if (draft) [0, 1].forEach((s) => { draft.bans[s].forEach((c) => G.champStats[c].ban++); draft.picks[s].forEach((c) => G.champStats[c].pick++); });
  return r;
}
export function simGame(ta: Team, tb: Team, decider: boolean) {
  const pa = starters(ta), pb = starters(tb);
  const D: DraftState = { bans: [[], []], picks: [[null, null, null], [null, null, null]], players: [pa, pb] };
  const flip = Math.random() < 0.5;
  for (const [s0, k] of DRAFT_SEQ) { const s = flip ? 1 - s0 : s0; const a = aiDraftAction(D, s, k); if (k === 'B') D.bans[s].push(a.champ); else D.picks[s][a.slot] = a.champ; }
  const A = battleTeam(ta, D.picks[0], pa), B = battleTeam(tb, D.picks[1], pb);
  fixColors(A, B);
  const b = new Battle([A, B], { decider });
  b.runHeadless();
  return { r: recordBattle(b, D), b };
}
export function simSeries(a: number, b: number, bo: number) {
  const ta = G.teams[a], tb = G.teams[b], need = Math.ceil(bo / 2), w = [0, 0];
  let star = null;
  while (w[0] < need && w[1] < need) {
    const { r } = simGame(ta, tb, w[0] === need - 1 && w[1] === need - 1);
    w[r.winner]++;
    for (const u of r.units) if (u.stats.k >= 7 && (!star || u.stats.k > star.k)) star = { k: u.stats.k, name: u.p.tag, champ: u.c.name, team: (u.team ? tb : ta).name };
  }
  [ta, tb].forEach((t) => starters(t).forEach((p) => (p.cond = Math.max(10, p.cond - (p.trait === 'Ironman' ? 5 : 10)))));
  return { w, star };
}
export function applySeries(a: number, b: number, w: number[], kind: string, weekKey: number) {
  const ta = G.teams[a], tb = G.teams[b];
  if (kind === 'regular') {
    if (w[0] > w[1]) { ta.w++; tb.l++; } else { tb.w++; ta.l++; }
    ta.gw += w[0]; ta.gl += w[1]; tb.gw += w[1]; tb.gl += w[0];
  }
  G.results.push({ season: G.season, week: weekKey, a, b, wa: w[0], wb: w[1], kind });
}
