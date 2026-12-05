// Dev page: runs an AI battle in the Pixi renderer (open /arena-test.html in dev).
import { Battle } from './battle/engine.ts';
import { CHAMPS } from './data/champions.ts';
import { genPlayer } from './game/players.ts';
import { ArenaView } from './render/arenaView.ts';
import { initPixi, mountPixi } from './render/pixiApp.ts';

const q = new URLSearchParams(location.search);
const pick = (ids: string[]) => ids.map((id) => ({ champ: id, player: genPlayer(0.6) }));
const ids = CHAMPS.map((c) => c.id);
const off = +(q.get('set') || 0) * 6;
const teams = [
  { name: 'Blue', abbr: 'BLU', color: '#3d8bff', tactic: 'balanced', emblem: 'wolf', picks: pick(ids.slice(off, off + 3)) },
  { name: 'Red', abbr: 'RED', color: '#ff3d5a', tactic: 'aggressive', emblem: 'flame', picks: pick(ids.slice(off + 3, off + 6)) },
];
(async () => {
  const app = await initPixi();
  mountPixi(document.getElementById('host'));
  const b = new Battle(teams as any);
  const view = new ArenaView(app, { quiet: true });
  view.setBattle(b);
  const until = +(q.get('t') || 22);
  // fast-forward with rendering consumption so effects are live at screenshot time
  while (b.t < until - 1.2 && !b.done) { b.step(1 / 60); b.ev.length = 0; }
  let last = performance.now();
  const loop = (ts: number) => {
    const dt = Math.min(0.05, (ts - last) / 1000); last = ts;
    for (let i = 0; i < 2; i++) b.step(dt / 2);
    view.consume(b); view.update(dt); view.draw(b); app.render();
    if (b.t >= until) { (window as any).arenaReady = true; return; }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
})();
