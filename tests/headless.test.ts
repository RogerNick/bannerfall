// Headless career test: plays whole seasons (regular season, playoffs, review,
// offseason, new season) using the real battle engine, and checks invariants.
// Run with: npm test
import { newGame } from '../src/game/league.ts';
import { simSeries, nextFixture } from '../src/game/sim.ts';
import { advance, newSeason, recordUserSeries, runOffseason, seasonReview } from '../src/game/season.ts';
import { G, exportCode, importCode, loadSave, store, pById } from '../src/game/state.ts';
import { salaryFor } from '../src/game/players.ts';

declare const process: any;
let fails = 0;
const check = (cond: boolean, msg: string) => { if (!cond) { fails++; console.error('FAIL:', msg); } };

const SEASONS = 3;
const t0 = Date.now();
newGame('Nova Knights', 'NVK', '#3d8bff', 'wolf');
G.sponsor = G.sponsorOffers[1]; G.sponsorOffers = null;
let userGames = 0;
for (let s = 0; s < SEASONS; s++) {
  let guard = 0;
  while (G.phase !== 'done' && guard++ < 40) {
    const fx = nextFixture();
    if (fx && fx.opp != null) {
      const r = simSeries(G.user, fx.opp, fx.bo);
      userGames++;
      const summary = recordUserSeries({ ...fx, wins: r.w });
      advance(summary);
    } else if (fx && fx.sim) {
      advance({ others: [] });
    } else throw new Error('No fixture in phase ' + G.phase);
  }
  check(G.phase === 'done', 'season reached done');
  check(G.playoffs.champion != null, 'has a champion');
  const rev = seasonReview();
  check(rev.place >= 1 && rev.place <= 8, 'valid final place ' + rev.place);
  runOffseason();
  check(G.phase === 'offseason', 'in offseason');
  for (const id of G.expiring.slice()) { const p = pById(id); p.salary = salaryFor(p); p.years = 2; G.expiring = G.expiring.filter((x) => x !== id); }
  newSeason();
  check(G.season === s + 2, 'season advanced');
  for (const t of G.teams) {
    check(t.roster.length >= 3, `${t.name} roster >= 3`);
    check(t.starters.length === 3, `${t.name} has 3 starters`);
  }
  console.log(`season ${s + 1} done: champion=${G.history.at(-1).champ}, user place=${G.history.at(-1).place}, money=${G.money}`);
}
// save round-trips
const code = exportCode();
check(importCode(code), 'save code imports');
check(G.season === SEASONS + 1, 'imported save keeps season');
check(loadSave(store.get()), 'local save loads');
check(!importCode('not a save'), 'garbage code rejected');
console.log(`user series played: ${userGames}, results logged: ${G.results.length}, ${(Date.now() - t0)}ms`);
if (fails) { console.error(fails + ' check(s) failed'); process.exit(1); }
console.log('ALL CHECKS PASSED');
