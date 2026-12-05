import { U } from '../core/util.ts';
import { CHAMPS } from '../data/champions.ts';
import { FIRST, TAGS, TRAITS } from '../data/league.ts';
import type { Player, Team } from './state.ts';

export function genPlayer(tier = 0.5, ageMin = 17, ageMax = 27): Player {
  const age = U.ri(ageMin, ageMax);
  const base = 38 + tier * 40;
  const atk = Math.round(U.clamp(base + U.rnd(-12, 12), 25, 95));
  const def = Math.round(U.clamp(base + U.rnd(-12, 12), 25, 95));
  const mastery: Record<string, number> = {};
  CHAMPS.forEach((c) => (mastery[c.id] = Math.round(U.rnd(5, 35))));
  // favourite champions
  const favs = U.shuffle(CHAMPS).slice(0, U.ri(2, 4));
  favs.forEach((c, i) => (mastery[c.id] = Math.round(U.clamp(45 + tier * 35 + U.rnd(-10, 15) - i * 6, 20, 99))));
  const pot = Math.round(U.clamp(age < 21 ? U.rnd(55, 99) : age < 25 ? U.rnd(45, 85) : U.rnd(35, 70), 30, 99));
  const p: Player = {
    id: U.uid(), name: U.pick(FIRST), tag: U.pick(TAGS) + (Math.random() < 0.18 ? U.ri(1, 99) : ''),
    age, atk, def, pot, mastery,
    trait: Math.random() < 0.65 ? U.pick(Object.keys(TRAITS)) : null,
    cond: 100, salary: 0, years: U.ri(1, 3),
    hue: U.ri(0, 359),
    stats: { k: 0, d: 0, a: 0, games: 0, mvp: 0, dmg: 0 }, career: { k: 0, d: 0, a: 0, games: 0, mvp: 0, titles: 0 },
  };
  p.salary = salaryFor(p);
  return p;
}
export function ovr(p: Player) { return Math.round((p.atk + p.def) / 2); }
export function salaryFor(p: Player) {
  const o = ovr(p);
  return Math.max(4, Math.round(Math.pow(Math.max(0, o - 30), 1.7) / 14 + (p.pot - 50) / 10));
}
export function signFee(p: Player) { return Math.round(salaryFor(p) * 6 + Math.max(0, p.pot - 60) * 1.5); }
export function topChamps(p: Player, n = 3) {
  return Object.entries(p.mastery).sort((a, b) => b[1] - a[1]).slice(0, n).map((e) => e[0]);
}
export function genFA(young?: boolean) {
  const p = young ? genPlayer(U.rnd(0.12, 0.42), 17, 19) : genPlayer(U.rnd(0.15, 0.62));
  p.years = 2;
  return p;
}
export function pScore(p: Player) { return ovr(p) * (0.85 + p.cond * 0.0015); }
export function autoStarters(t: Team) {
  t.starters = t.roster.slice().sort((a, b) => pScore(b) - pScore(a)).slice(0, 3).map((p) => p.id);
}
export function starters(t: Team): Player[] {
  let s = t.starters.map((id) => t.roster.find((p) => p.id === id)).filter(Boolean);
  if (s.length < 3) {
    const rest = t.roster.filter((p) => !s.includes(p)).sort((a, b) => pScore(b) - pScore(a));
    s = s.concat(rest.slice(0, 3 - s.length));
    t.starters = s.map((p) => p.id);
  }
  return s;
}
export function autoStartersKeep(t: Team) {
  t.starters = t.starters.filter((id) => t.roster.some((p) => p.id === id));
  starters(t);
}
