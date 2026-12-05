// League setup, schedule, standings, news, sponsors and finances (pure logic).
import { U } from '../core/util.ts';
import { CHAMPS } from '../data/champions.ts';
import { EMBLEMS, REG_WEEKS, SPONSORS, TACTICS, TEAM_COLORS, TEAM_NAMES } from '../data/league.ts';
import { autoStarters, genFA, genPlayer } from './players.ts';
import { G, save, setG, setPatch, userTeam, type Team } from './state.ts';

export function newGame(name: string, abbr: string, color: string, emblem: string) {
  const pool = U.shuffle(TEAM_NAMES).filter((t) => t[0].toLowerCase() !== name.toLowerCase() && t[1] !== abbr).slice(0, 7);
  const colors = U.shuffle(TEAM_COLORS.filter((c) => c !== color));
  const ems = U.shuffle(EMBLEMS);
  const tiers = U.shuffle([0.8, 0.7, 0.62, 0.55, 0.47, 0.4, 0.32]);
  const teams = [mkTeam(name, abbr, color, emblem, 0.37, true)];
  pool.forEach((t, i) => teams.push(mkTeam(t[0], t[1], colors[i % colors.length], ems[i % ems.length], tiers[i], false)));
  teams.forEach((t, i) => (t.id = i));
  setG({
    v: 1, season: 1, week: 0, phase: 'regular', money: 800, fans: 5000, user: 0, teams,
    freeAgents: Array.from({ length: 14 }, () => genFA()),
    facilities: { training: 1, recovery: 1, analyst: 1, arena: 1 }, training: {}, news: [], champStats: {},
    patch: { mods: {}, notes: ['Season 1 launch patch: all champions at base values.'] }, playoffs: null, sponsor: null, sponsorOffers: null,
    history: [], schedule: makeSchedule(8), results: [], finance: [], sound: true,
  });
  setPatch(G.patch.mods);
  resetChampStats();
  offerSponsors();
  addNews(`Welcome, coach! ${name} join the Bannerfall League for Season 1. Pick a sponsor, set your starters and train up before Week 1.`, 'big');
  save();
}
export function mkTeam(name: string, abbr: string, color: string, emblem: string, tier: number, user: boolean): Team {
  const roster = [];
  for (let i = 0; i < 4; i++) roster.push(genPlayer(U.clamp(tier + U.rnd(-0.08, 0.08) + (user && i === 0 ? 0.1 : 0), 0.08, 0.95)));
  const t: Team = { name, abbr, color, emblem, user, roster, starters: [], tactic: user ? 'balanced' : U.pick(Object.keys(TACTICS)), w: 0, l: 0, gw: 0, gl: 0 };
  autoStarters(t);
  return t;
}
export function makeSchedule(n: number) {
  const ids = [...Array(n).keys()], rounds: number[][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) { const a = ids[i], b = ids[n - 1 - i]; pairs.push(r % 2 ? [b, a] : [a, b]); }
    rounds.push(pairs);
    ids.splice(1, 0, ids.pop());
  }
  return U.shuffle(rounds);
}
export function resetChampStats() { G.champStats = {}; CHAMPS.forEach((c) => (G.champStats[c.id] = { pick: 0, ban: 0, win: 0, games: 0 })); }
export function standings() { return G.teams.slice().sort((a, b) => b.w - a.w || b.gw - b.gl - (a.gw - a.gl) || b.gw - a.gw); }
export function addNews(s: string, type = '') {
  G.news.unshift({ s, type, when: `S${G.season} · ${weekLabel(true)}` });
  if (G.news.length > 60) G.news.length = 60;
}
export function weekLabel(short?: boolean) {
  if (G.phase === 'regular') return short ? `Wk ${G.week + 1}` : `Week ${G.week + 1} of ${REG_WEEKS}`;
  if (G.phase === 'playoffs') return G.playoffs.stage === 'semis' ? 'Semifinals' : G.playoffs.stage === 'final' ? 'Grand Final' : 'Season over';
  return 'Offseason';
}
export function offerSponsors() {
  const m = (1 + (G.season - 1) * 0.12) * (1 + G.fans / 60000);
  const names = U.shuffle(SPONSORS);
  G.sponsorOffers = [
    { name: names[0], weekly: Math.round(60 * m), win: 0, title: 0, style: 'Steady pay' },
    { name: names[1], weekly: Math.round(30 * m), win: Math.round(42 * m), title: 0, style: 'Win bonus' },
    { name: names[2], weekly: Math.round(20 * m), win: Math.round(14 * m), title: Math.round(550 * m), style: 'Title chaser' },
  ];
}
export function weeklyIncome() {
  const s = G.sponsor || { weekly: 0 };
  return { sponsor: s.weekly, fans: Math.round((G.fans / 1000) * 8 * (1 + 0.25 * (G.facilities.arena - 1))) };
}
export function weeklyCosts() {
  const sal = userTeam().roster.reduce((a, p) => a + p.salary, 0);
  const up = Object.values(G.facilities).reduce((a, l) => a + l, 0) * 3;
  return { salaries: sal, upkeep: up };
}
