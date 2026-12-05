// Real-time 3v3 arena simulation. Logic and balance are unchanged from the
// original game; the renderer consumes the `ev` event queue each frame.
import { U } from '../core/util.ts';
import { CH } from '../data/champions.ts';
import { TACTICS } from '../data/league.ts';
import { PATCH } from '../game/state.ts';

export const ARENA = { W: 1000, H: 560,
  bases: [{ x: 70, y: 280 }, { x: 930, y: 280 }],
  pillars: [{ x: 330, y: 150, r: 30 }, { x: 670, y: 150, r: 30 }, { x: 330, y: 410, r: 30 }, { x: 670, y: 410, r: 30 }],
  crown: { x: 500, y: 280 },
};

export type Unit = any;
export type BattleEvent = any;
export interface BattleTeam { name: string; abbr: string; color: string; tactic?: string; bonus?: number; picks: { champ: string; player: any }[] }

export class Battle {
  teams: BattleTeam[]; opts: any; t: number; len: number; otMax: number; ot: boolean;
  score: number[]; done: boolean; winner: number; units: Unit[]; projs: any[]; zones: any[]; ev: BattleEvent[]; feed: any[];
  crown: { active: boolean; prog: number[]; spawns: number[]; idx: number }; crownBuff: number[]; crowns: number[];
  // teams: [{name,color,tactic,bonus,picks:[{champ,player}]}]
  constructor(teams: BattleTeam[], opts: any = {}) {
    this.teams = teams; this.opts = opts;
    this.t = 0; this.len = 60; this.otMax = 30; this.ot = false;
    this.score = [0, 0]; this.done = false; this.winner = -1;
    this.units = []; this.projs = []; this.zones = []; this.ev = []; this.feed = [];
    this.crown = { active: false, prog: [0, 0], spawns: [20, 44], idx: 0 };
    this.crownBuff = [0, 0];
    this.crowns = [0, 0];
    teams.forEach((tm, ti) => {
      const shot = tm.picks.some(pk => pk.player.trait === 'Shotcaller') ? 1.04 : 1;
      tm.picks.forEach((pk, i) => this.units.push(this.makeUnit(ti, pk, i, shot * (tm.bonus || 1), tm.tactic || 'balanced')));
    });
  }
  makeUnit(team, pk, i, teamM, tactic) {
    const c = CH[pk.champ], p = pk.player;
    let cond = p.trait === 'Veteran' ? Math.max(60, p.cond) : p.cond;
    const mast = p.mastery[c.id] || 0;
    let dmgM = (0.7 + p.atk * 0.006) * (0.9 + mast * 0.002) * (0.85 + cond * 0.0015) * teamM;
    let takenM = (1.3 - p.def * 0.006) / (0.9 + mast * 0.002) / (0.85 + cond * 0.0015);
    let cdM = 1;
    const pm = PATCH[c.id] || { hp: 1, atk: 1 };
    dmgM *= pm.atk;
    const tr = p.trait;
    if (tr === 'Aggressive') { dmgM *= 1.08; takenM *= 1.05; }
    if (tr === 'Anchor' && (c.role === 'Tank' || c.role === 'Support')) takenM *= 0.9;
    if (tr === 'Sniper' && (c.role === 'Marksman' || c.role === 'Mage')) dmgM *= 1.1;
    if (tr === 'Duelist' && (c.role === 'Fighter' || c.role === 'Assassin')) dmgM *= 1.1;
    if (tr === 'Playmaker') cdM = 0.88;
    if (tr === 'Clutch' && this.opts.decider) { dmgM *= 1.12; takenM *= 0.9; }
    const b = ARENA.bases[team];
    const u = {
      id: team * 10 + i, team, c, p, name: p.tag, tactic: TACTICS[tactic],
      x: b.x + (team ? -30 : 30), y: b.y + (i - 1) * 60, r: 17,
      hp: Math.round(c.hp * pm.hp), maxHp: Math.round(c.hp * pm.hp), dmgM, takenM, cdM,
      atkT: Math.random() * 0.5, sk: c.skill.cd * (0.3 + Math.random() * 0.4), ul: c.ult.cd * 0.55 + Math.random() * 3,
      face: team ? -1 : 1, swing: 0, hurt: 0, cast: 0, walk: Math.random() * 10, moving: false,
      st: {}, dead: false, resp: 0, retreat: false, recent: [], target: null, retgt: 0, dotAcc: 0, channel: null,
      stats: { k: 0, d: 0, a: 0, dmg: 0, heal: 0, taken: 0 },
    };
    return u;
  }
  // ---------- helpers ----------
  alive(u) { return !u.dead; }
  enemies(u, vis = true) { return this.units.filter(e => e.team !== u.team && !e.dead && (!vis || !(e.st.invis > 0))); }
  allies(u, self = true) { return this.units.filter(a => a.team === u.team && !a.dead && (self || a !== u)); }
  inR(x, y, r, team, vis = true) { return this.units.filter(e => e.team === team && !e.dead && (!vis || !(e.st.invis > 0)) && Math.hypot(e.x - x, e.y - y) <= r + e.r); }
  hpPct(u) { return u.hp / u.maxHp; }
  cluster(u, maxR, rad) {
    let best = null, bc = 0;
    for (const e of this.enemies(u)) {
      if (U.dist(u, e) > maxR) continue;
      const n = this.inR(e.x, e.y, rad, e.team).length;
      if (n > bc) { bc = n; best = e; }
    }
    return best ? { x: best.x, y: best.y, n: bc } : null;
  }
  blink(u, x, y) {
    const fx = u.x, fy = u.y;
    u.x = U.clamp(x, 30, ARENA.W - 30); u.y = U.clamp(y, 30, ARENA.H - 30);
    this.ev.push({ k: 'dash', x1: fx, y1: fy, x2: u.x, y2: u.y, col: u.c.look.acc });
  }
  get otTime() { return this.ot ? this.t - this.len : 0; }

  // ---------- combat ----------
  damage(src, tgt, amt, o: any = {}) {
    if (!tgt || tgt.dead) return 0;
    if (tgt.st.inv > 0) { this.ev.push({ k: 'txt', x: tgt.x, y: tgt.y - 30, s: 'IMMUNE', col: '#ffe9a0' }); return 0; }
    if (tgt.st.parry > 0 && o.basic) {
      this.ev.push({ k: 'txt', x: tgt.x, y: tgt.y - 30, s: 'PARRY', col: '#fff' });
      this.ev.push({ k: 'slash', x: src.x, y: src.y, col: tgt.c.look.acc });
      this.damage(tgt, src, tgt.c.atk * tgt.dmgM * 1.2, {});
      return 0;
    }
    let a = amt * tgt.takenM * 100 / (100 + tgt.c.armor);
    if (tgt.st.cursed > 0) a *= 1.25;
    if (this.crownBuff[src.team] > this.t) a *= 1.2;
    if (src.st.invis > 0) a *= 1.5;
    if (this.ot && src.p.trait === 'Clutch' && !this.opts.decider) a *= 1.12;
    if (tgt.st.shield > 0) {
      const ab = Math.min(tgt.st.shield, a); tgt.st.shield -= ab; a -= ab;
      if (ab > 0 && !o.dot) this.ev.push({ k: 'shieldhit', x: tgt.x, y: tgt.y });
    }
    if (a <= 0) return 0;
    tgt.hp -= a; tgt.hurt = 0.18; tgt.stats.taken += a; src.stats.dmg += a;
    tgt.recent.push({ id: src.id, t: this.t });
    if (src.st.rage > 0 && o.basic) this.heal(src, src, a * 0.35, true);
    if (o.dot) { tgt.dotAcc += a; if (tgt.dotAcc > 18) { this.ev.push({ k: 'num', x: tgt.x, y: tgt.y - 26, v: tgt.dotAcc, col: o.col || '#b6ff5c' }); tgt.dotAcc = 0; } }
    else this.ev.push({ k: 'num', x: tgt.x, y: tgt.y - 26, v: a, col: o.big ? '#ffde59' : '#ffffff', big: o.big });
    if (tgt.hp <= 0) { this.kill(src, tgt); return -1; }
    return a;
  }
  heal(src, tgt, amt, quiet?: boolean) {
    if (!tgt || tgt.dead) return;
    const add = Math.min(amt, tgt.maxHp - tgt.hp);
    if (add <= 0) return;
    tgt.hp += add; src.stats.heal += add;
    if (!quiet || add > 30) this.ev.push({ k: 'num', x: tgt.x, y: tgt.y - 26, v: add, col: '#5dffa8', heal: true });
  }
  kill(src, tgt) {
    tgt.dead = true; tgt.hp = 0;
    tgt.resp = Math.min(9, 4 + this.t / 15);
    tgt.stats.d++;
    const killer = src.team !== tgt.team ? src : null;
    if (killer) { killer.stats.k++; this.score[killer.team]++; }
    else { this.score[1 - tgt.team]++; }
    const seen = new Set();
    for (const r of tgt.recent) {
      if (this.t - r.t > 7 || seen.has(r.id) || (killer && r.id === killer.id)) continue;
      const a = this.units.find(x => x.id === r.id);
      if (a && a.team !== tgt.team) { a.stats.a++; seen.add(r.id); }
    }
    tgt.recent = []; tgt.st = {}; tgt.channel = null; tgt.target = null; tgt.retreat = false;
    this.ev.push({ k: 'death', x: tgt.x, y: tgt.y, col: this.teams[tgt.team].color, champ: tgt.c.id, team: tgt.team });
    this.feed.push({ t: this.t, killer: killer || src, victim: tgt });
    if (this.feed.length > 6) this.feed.shift();
  }
  basic(u, tgt) {
    const c = u.c;
    let dmg = c.atk * u.dmgM;
    if (u.st.nextBonus) { dmg += u.st.nextBonus * u.dmgM; u.st.nextBonus = 0; }
    u.swing = 0.22; u.face = tgt.x >= u.x ? 1 : -1;
    if (c.range > 100) {
      const kinds = { Marksman: c.id === 'gunner' ? 'bullet' : 'arrow', Mage: 'bolt', Support: 'orb' };
      this.projs.push({ x: u.x + u.face * 14, y: u.y - 10, tgt, spd: c.id === 'gunner' ? 900 : 620, col: c.look.acc, kind: kinds[c.role] || 'orb',
        hit: () => this.damage(u, tgt, dmg, { basic: true }) });
    } else {
      this.damage(u, tgt, dmg, { basic: true });
      this.ev.push({ k: 'slash', x: tgt.x, y: tgt.y, col: c.look.acc, dir: u.face });
    }
  }
  // ---------- skills ----------
  castSkill(u, ult) {
    const c = u.c, T = u.target, A = c.atk * u.dmgM, d = T ? U.dist(u, T) : 1e9;
    const en = this.enemies(u), ot = 1 - u.team;
    const say = () => { u.cast = 0.4; this.ev.push({ k: ult ? 'ult' : 'skill', u, name: ult ? c.ult.name : c.skill.name, col: c.look.acc, x: u.x, y: u.y }); };
    const id = c.id;
    if (!ult) switch (id) {
      case 'bulwark': if (T && d < 180) { this.blink(u, T.x - (T.x - u.x) / d * 28, T.y - (T.y - u.y) / d * 28); say(); this.damage(u, T, 60 + A * 0.6); T.st.stun = 1.2; this.ev.push({ k: 'ring', x: T.x, y: T.y, r: 40, col: '#bcd8ff' }); return true; } break;
      case 'golem': { const h = this.inR(u.x, u.y, 110, ot); if (h.length) { say(); h.forEach(e => { this.damage(u, e, 70 + A * 0.6); e.st.slow = 2; e.st.slowF = 0.4; }); this.ev.push({ k: 'ring', x: u.x, y: u.y, r: 110, col: c.look.acc, shake: 4 }); return true; } } break;
      case 'berserker': { const h = this.inR(u.x, u.y, 95, ot); if (h.length) { say(); let tot = 0; h.forEach(e => { const v = this.damage(u, e, 110 + A * 0.4); if (v > 0) tot += v; }); this.heal(u, u, tot * 0.3); this.ev.push({ k: 'spin', x: u.x, y: u.y, r: 95, col: '#ff6a4a' }); return true; } } break;
      case 'lancer': if (T && d < 210) { const L = Math.min(d + 20, 190), nx = (T.x - u.x) / d, ny = (T.y - u.y) / d; const x1 = u.x, y1 = u.y; say(); this.blink(u, u.x + nx * L, u.y + ny * L); this.lineHit(u, x1, y1, u.x, u.y, 36, e => this.damage(u, e, 90 + A * 0.4)); return true; } break;
      case 'duelist': if (en.some(e => U.dist(u, e) < 120) && u.hp < u.maxHp * 0.85) { say(); u.st.parry = 1.5; this.ev.push({ k: 'ring', x: u.x, y: u.y, r: 30, col: '#fff' }); return true; } break;
      case 'shade': { const vs = en.filter(e => U.dist(u, e) < 350).sort((a, b) => this.hpPct(a) - this.hpPct(b)); if (vs.length) { const v = vs[0], dd = U.dist(u, v) || 1; say(); this.blink(u, v.x + (v.x - u.x) / dd * 26, v.y + (v.y - u.y) / dd * 26); u.st.nextBonus = 110; u.target = v; u.atkT = 0; return true; } } break;
      case 'viper': if (T && d < 70) { say(); T.st.poison = 5; T.st.poisonDps = 40 * u.dmgM; T.st.poisonBy = u; this.ev.push({ k: 'burst', x: T.x, y: T.y, col: '#b6ff5c', n: 10 }); return true; } break;
      case 'ranger': { const h = en.filter(e => U.dist(u, e) <= c.range + 20); if (h.length) { say(); for (let i = 0; i < 3; i++) { const e = U.pick(h); this.projs.push({ x: u.x, y: u.y - 10, tgt: e, spd: 700, col: '#fff3c4', kind: 'arrow', delay: i * 0.12, hit: () => this.damage(u, e, 70 * u.dmgM) }); } return true; } } break;
      case 'gunner': { const m = en.find(e => U.dist(u, e) < 110); if (m) { const dd = U.dist(u, m) || 1; say(); this.blink(u, u.x + (u.x - m.x) / dd * 140, u.y + (u.y - m.y) / dd * 140); u.st.nextBonus = 80; return true; } } break;
      case 'pyro': if (T && d <= c.range + 10) { say(); const tx = T; this.projs.push({ x: u.x, y: u.y - 12, tgt: tx, spd: 480, col: '#ff8a1e', kind: 'fireball', big: true, hit: () => { this.inR(tx.x, tx.y, 70, ot, false).forEach(e => this.damage(u, e, 140 * u.dmgM)); this.ev.push({ k: 'explode', x: tx.x, y: tx.y, r: 70, col: '#ff7a1e', shake: 3 }); } }); return true; } break;
      case 'frost': if (T && d <= c.range + 10) { say(); this.projs.push({ x: u.x, y: u.y - 12, tgt: T, spd: 700, col: '#bff3ff', kind: 'lance', big: true, hit: () => { this.damage(u, T, 120 * u.dmgM); T.st.slow = 2.5; T.st.slowF = 0.5; this.ev.push({ k: 'burst', x: T.x, y: T.y, col: '#bff3ff', n: 12 }); } }); return true; } break;
      case 'storm': if (T && d <= c.range + 10) { say(); let cur = u, tgt = T, dmg = 110 * u.dmgM; const hit = new Set(); for (let i = 0; i < 4 && tgt; i++) { hit.add(tgt); this.ev.push({ k: 'bolt', x1: cur.x, y1: cur.y - 10, x2: tgt.x, y2: tgt.y - 10, col: '#7fe8ff' }); this.damage(u, tgt, dmg); dmg *= 0.8; cur = tgt; tgt = this.enemies(u).filter(e => !hit.has(e) && U.dist(cur, e) < 190).sort((a, b) => U.dist(cur, a) - U.dist(cur, b))[0]; } return true; } break;
      case 'hexer': if (T && d <= c.range + 10) { say(); this.damage(u, T, 80 * u.dmgM); T.st.cursed = 4; this.ev.push({ k: 'burst', x: T.x, y: T.y, col: '#ff5fd2', n: 12 }); return true; } break;
      case 'cleric': { const a = this.allies(u).filter(x => U.dist(u, x) < 260 && this.hpPct(x) < 0.8).sort((p, q) => this.hpPct(p) - this.hpPct(q))[0]; if (a) { say(); this.heal(u, a, 150 + A * 1.2); this.ev.push({ k: 'healfx', x: a.x, y: a.y }); return true; } } break;
      case 'bard': if (en.some(e => U.dist(u, e) < 320)) { say(); this.allies(u).filter(a => U.dist(u, a) < 260).forEach(a => { a.st.tempo = 4; this.heal(u, a, 60); }); this.ev.push({ k: 'ring', x: u.x, y: u.y, r: 260, col: '#ffe08a' }); return true; } break;
      case 'warden': { const a = this.allies(u).filter(x => U.dist(u, x) < 260 && this.hpPct(x) < 0.75).sort((p, q) => this.hpPct(p) - this.hpPct(q))[0]; if (a) { say(); a.st.shield = (a.st.shield || 0) + 200 * u.dmgM; a.st.shieldT = 4; this.ev.push({ k: 'ring', x: a.x, y: a.y, r: 30, col: '#9ff0ff' }); return true; } } break;
    }
    else switch (id) {
      case 'bulwark': { const h = this.inR(u.x, u.y, 170, ot); if (h.length >= 2 || (h.length && u.hp < u.maxHp * 0.7)) { say(); u.st.shield = 450; u.st.shieldT = 4; h.forEach(e => { e.st.taunt = 2; e.st.tauntBy = u; }); this.allies(u, false).filter(a => U.dist(a, u) < 180).forEach(a => { a.st.shield = (a.st.shield || 0) + 150; a.st.shieldT = 4; }); this.ev.push({ k: 'ring', x: u.x, y: u.y, r: 170, col: '#bcd8ff', shake: 6 }); return true; } } break;
      case 'golem': { const cl = this.cluster(u, 330, 130); if (cl && (cl.n >= 2 || u.ulWait > 6)) { say(); this.blink(u, cl.x, cl.y); this.inR(cl.x, cl.y, 130, ot).forEach(e => { this.damage(u, e, 150 + A, { big: true }); e.st.stun = 1.4; }); this.ev.push({ k: 'explode', x: cl.x, y: cl.y, r: 130, col: '#5ef0c8', shake: 10 }); return true; } } break;
      case 'berserker': if (T && d < 130) { say(); u.st.rage = 6; this.ev.push({ k: 'burst', x: u.x, y: u.y, col: '#ff3b2e', n: 24 }); return true; } break;
      case 'lancer': if (T && d < 380) { const nx = (T.x - u.x) / d, ny = (T.y - u.y) / d, x1 = u.x, y1 = u.y; say(); this.blink(u, u.x + nx * Math.min(400, d + 80), u.y + ny * Math.min(400, d + 80)); this.lineHit(u, x1, y1, u.x, u.y, 44, e => { this.damage(u, e, 200 + A, { big: true }); e.st.stun = 1; }); this.ev.push({ k: 'shake', v: 8 }); return true; } break;
      case 'duelist': if (T && d < 90) { say(); for (let i = 0; i < 5; i++) { if (T.dead) break; this.damage(u, T, 42 + A * 0.5, { big: i === 4 }); } this.ev.push({ k: 'flurry', x: T.x, y: T.y, col: '#ff4a5a' }); return true; } break;
      case 'shade': { const v = en.filter(e => U.dist(u, e) < 420 && this.hpPct(e) < 0.45).sort((a, b) => a.hp - b.hp)[0]; if (v) { say(); this.blink(u, v.x - 24 * (v.x > u.x ? 1 : -1), v.y); const r = this.damage(u, v, 220 + A + (v.maxHp - v.hp) * 0.35, { big: true }); if (r === -1) { u.sk = 0; this.ev.push({ k: 'txt', x: u.x, y: u.y - 40, s: 'RESET', col: '#c9b2ff' }); } this.ev.push({ k: 'reap', x: v.x, y: v.y }); return true; } } break;
      case 'viper': if (T && (d < 200) && (u.hp < u.maxHp * 0.6 || this.hpPct(T) < 0.7)) { say(); u.st.invis = 4; this.ev.push({ k: 'smoke', x: u.x, y: u.y }); return true; } break;
      case 'ranger': { const v = en.filter(e => this.hpPct(e) < 0.65).sort((a, b) => a.hp - b.hp)[0]; if (v) { say(); u.channel = { t: 0.9, fn: () => { const tv = v.dead ? this.enemies(u).sort((a, b) => a.hp - b.hp)[0] : v; if (!tv) return; this.projs.push({ x: u.x, y: u.y - 12, tgt: tv, spd: 1800, col: '#fff', kind: 'snipe', big: true, hit: () => this.damage(u, tv, 260 * u.dmgM, { big: true }) }); this.ev.push({ k: 'shake', v: 4 }); } }; return true; } } break;
      case 'gunner': { const h = en.filter(e => U.dist(u, e) < 330); if (h.length) { say(); for (let i = 0; i < 6; i++) { const e = U.pick(h); this.projs.push({ x: u.x, y: u.y - 12, tgt: e, spd: 520, col: '#ffb13d', kind: 'rocket', delay: i * 0.13, hit: () => { this.inR(e.x, e.y, 60, ot, false).forEach(x => this.damage(u, x, 62 * u.dmgM)); this.ev.push({ k: 'explode', x: e.x, y: e.y, r: 55, col: '#ffb13d', shake: 2 }); } }); } return true; } } break;
      case 'pyro': { const cl = this.cluster(u, 330, 120); if (cl && (cl.n >= 2 || u.ulWait > 5)) { say(); this.zones.push({ kind: 'meteor', x: cl.x, y: cl.y, r: 120, t: 0, dur: 1.1, team: ot, src: u, fired: false }); return true; } } break;
      case 'frost': { const cl = this.cluster(u, 300, 150); if (cl && (cl.n >= 2 || u.ulWait > 5)) { say(); this.zones.push({ kind: 'blizzard', x: cl.x, y: cl.y, r: 150, t: 0, dur: 4, team: ot, src: u, tick: 0 }); return true; } } break;
      case 'storm': { const h = en.filter(e => U.dist(u, e) < 600); if (h.length >= 2 || (h.length && u.ulWait > 4)) { say(); h.forEach(e => { this.damage(u, e, 150 * u.dmgM, { big: true }); e.st.stun = 0.8; this.ev.push({ k: 'strike', x: e.x, y: e.y, col: '#9ff4ff' }); }); this.ev.push({ k: 'shake', v: 7 }); return true; } } break;
      case 'hexer': if (T && d < c.range + 80) { say(); this.zones.push({ kind: 'doom', tgt: T, x: T.x, y: T.y, r: 40, t: 0, dur: 2.5, team: ot, src: u }); return true; } break;
      case 'cleric': { const al = this.allies(u); const miss = al.reduce((s, a) => s + a.maxHp - a.hp, 0); if (miss > 750 || al.some(a => this.hpPct(a) < 0.33)) { say(); al.forEach(a => { this.heal(u, a, 280); a.st.stun = 0; a.st.slow = 0; a.st.poison = 0; a.st.cursed = 0; this.ev.push({ k: 'healfx', x: a.x, y: a.y, big: true }); }); return true; } } break;
      case 'bard': { const h = this.inR(u.x, u.y, 220, ot); if (h.length >= 2 || (h.length && this.allies(u).some(a => this.hpPct(a) < 0.4))) { say(); h.forEach(e => { e.st.stun = 1.6; e.st.sleep = 1.6; }); this.ev.push({ k: 'ring', x: u.x, y: u.y, r: 220, col: '#ff9ad5', shake: 3 }); return true; } } break;
      case 'warden': { const a = this.allies(u).filter(x => U.dist(u, x) < 300 && this.hpPct(x) < 0.3)[0]; if (a && this.enemies(u).some(e => U.dist(a, e) < 300)) { say(); a.st.inv = 2.5; this.allies(u).filter(x => U.dist(u, x) < 250).forEach(x => { x.st.shield = (x.st.shield || 0) + 120; x.st.shieldT = 4; }); this.ev.push({ k: 'ring', x: a.x, y: a.y, r: 50, col: '#fff1a8', shake: 3 }); return true; } } break;
    }
    return false;
  }
  lineHit(u, x1, y1, x2, y2, w, fn) {
    const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1;
    for (const e of this.enemies(u, false)) {
      const t = U.clamp(((e.x - x1) * dx + (e.y - y1) * dy) / L2, 0, 1);
      if (Math.hypot(x1 + dx * t - e.x, y1 + dy * t - e.y) <= w + e.r) fn(e);
    }
  }
  // ---------- main loop ----------
  step(dt) {
    if (this.done) return;
    this.t += dt;
    // crown
    const cr = this.crown;
    if (!cr.active && cr.idx < cr.spawns.length && this.t >= cr.spawns[cr.idx] && !this.ot) { cr.active = true; cr.prog = [0, 0]; cr.idx++; this.ev.push({ k: 'crownspawn' }); }
    if (cr.active) {
      const inA = this.inR(ARENA.crown.x, ARENA.crown.y, 60, 0, false).length, inB = this.inR(ARENA.crown.x, ARENA.crown.y, 60, 1, false).length;
      [inA, inB].forEach((n, ti) => {
        const other = ti ? inA : inB;
        if (n && !other) cr.prog[ti] += dt * (0.7 + 0.3 * n) * this.unitsTac(ti).cap;
        else if (!n) cr.prog[ti] = Math.max(0, cr.prog[ti] - dt * 0.5);
      });
      const w = cr.prog.findIndex(p => p >= 3.5);
      if (w >= 0) { cr.active = false; this.score[w] += 2; this.crowns[w]++; this.crownBuff[w] = this.t + 15; this.ev.push({ k: 'crowntaken', team: w, shake: 6 }); this.feed.push({ t: this.t, crown: w }); if (this.feed.length > 6) this.feed.shift(); }
    }
    for (const u of this.units) this.updUnit(u, dt);
    // projectiles
    for (const p of this.projs) {
      if (p.delay > 0) { p.delay -= dt; continue; }
      const tx = p.tgt.x, ty = p.tgt.y - 8, d = Math.hypot(tx - p.x, ty - p.y), mv = p.spd * dt;
      p.ang = Math.atan2(ty - p.y, tx - p.x);
      if (d <= mv + 6) { p.dead = true; if (!p.tgt.dead || p.kind === 'fireball' || p.kind === 'rocket') p.hit(); }
      else { p.x += (tx - p.x) / d * mv; p.y += (ty - p.y) / d * mv; }
    }
    this.projs = this.projs.filter(p => !p.dead);
    // zones
    for (const z of this.zones) {
      z.t += dt;
      if (z.kind === 'meteor' && !z.fired && z.t >= z.dur) { z.fired = true; this.inR(z.x, z.y, z.r, z.team, false).forEach(e => { this.damage(z.src, e, 300 * z.src.dmgM, { big: true }); e.st.slow = 1.5; e.st.slowF = 0.3; }); this.ev.push({ k: 'explode', x: z.x, y: z.y, r: z.r, col: '#ff5a1e', shake: 12, meteor: true }); }
      if (z.kind === 'blizzard') { z.tick -= dt; this.inR(z.x, z.y, z.r, z.team, false).forEach(e => { e.st.slow = 0.4; e.st.slowF = 0.6; }); if (z.tick <= 0) { z.tick = 0.25; this.inR(z.x, z.y, z.r, z.team, false).forEach(e => this.damage(z.src, e, 60 * 0.25 * z.src.dmgM, { dot: true, col: '#bff3ff' })); } }
      if (z.kind === 'doom') { if (!z.tgt.dead) { z.x = z.tgt.x; z.y = z.tgt.y; } if (z.t >= z.dur && !z.fired) { z.fired = true; if (!z.tgt.dead) { this.damage(z.src, z.tgt, 320 * z.src.dmgM, { big: true }); this.ev.push({ k: 'explode', x: z.x, y: z.y, r: 60, col: '#ff5fd2', shake: 6 }); } } }
    }
    this.zones = this.zones.filter(z => z.t < z.dur + (z.kind === 'meteor' ? 0.05 : 0));
    // end
    if (!this.ot && this.t >= this.len) {
      if (this.score[0] !== this.score[1]) this.finish(this.score[0] > this.score[1] ? 0 : 1);
      else { this.ot = true; this.ev.push({ k: 'overtime' }); }
    } else if (this.ot) {
      if (this.score[0] !== this.score[1]) this.finish(this.score[0] > this.score[1] ? 0 : 1);
      else if (this.t >= this.len + this.otMax) {
        const d0 = this.units.filter(u => u.team === 0).reduce((s, u) => s + u.stats.dmg, 0), d1 = this.units.filter(u => u.team === 1).reduce((s, u) => s + u.stats.dmg, 0);
        this.finish(d0 >= d1 ? 0 : 1);
      }
    }
  }
  unitsTac(ti) { return TACTICS[this.teams[ti].tactic || 'balanced']; }
  finish(w) { this.done = true; this.winner = w; this.ev.push({ k: 'end', w }); }
  updUnit(u, dt) {
    if (u.dead) {
      u.resp -= dt;
      if (u.resp <= 0) { const b = ARENA.bases[u.team]; u.dead = false; u.hp = u.maxHp; u.x = b.x + U.rnd(-15, 15); u.y = b.y + U.rnd(-40, 40); u.st = {}; this.ev.push({ k: 'spawn', x: u.x, y: u.y, col: this.teams[u.team].color }); }
      return;
    }
    u.swing = Math.max(0, u.swing - dt); u.hurt = Math.max(0, u.hurt - dt); u.cast = Math.max(0, u.cast - dt);
    const st = u.st;
    for (const k of ['stun', 'slow', 'invis', 'inv', 'taunt', 'poison', 'rage', 'tempo', 'cursed', 'parry', 'shieldT', 'sleep']) if (st[k] > 0) st[k] -= dt;
    if (!(st.shieldT > 0)) st.shield = 0;
    if (st.poison > 0 && st.poisonBy) this.damage(st.poisonBy, u, st.poisonDps * dt, { dot: true });
    if (u.dead) return;
    const base = ARENA.bases[u.team];
    const atBase = Math.hypot(u.x - base.x, u.y - base.y) < 85;
    if (atBase && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.3 * dt);
    const cdr = dt / u.cdM;
    u.sk -= cdr; u.ul -= cdr;
    u.ulWait = u.ul < 0 ? -u.ul : 0;
    u.atkT -= dt * (st.rage > 0 ? 1.6 : 1) * (st.tempo > 0 ? 1.3 : 1);
    if (st.stun > 0) { u.moving = false; return; }
    if (u.channel) { u.channel.t -= dt; u.moving = false; if (u.channel.t <= 0) { const f = u.channel.fn; u.channel = null; f(); } return; }
    // retreat logic
    const tac = u.tactic;
    if (!u.retreat && u.hp < u.maxHp * tac.retreat && u.c.role !== 'Tank' && !this.ot) {
      const nearLow = this.enemies(u).some(e => U.dist(u, e) < u.c.range + 30 && this.hpPct(e) < 0.2);
      if (!nearLow) u.retreat = true;
    }
    if (u.retreat && (u.hp > u.maxHp * 0.85 || this.ot)) u.retreat = false;
    // targeting
    u.retgt -= dt;
    if (st.taunt > 0 && st.tauntBy && !st.tauntBy.dead) u.target = st.tauntBy;
    else if (u.retgt <= 0 || !u.target || u.target.dead || u.target.st.invis > 0) { u.retgt = 0.45; u.target = this.chooseTarget(u); }
    const T = u.target;
    // skills
    if (u.ul <= 0 && !u.retreat && this.castSkill(u, true)) u.ul = u.c.ult.cd;
    if (u.sk <= 0 && this.castSkill(u, false)) u.sk = u.c.skill.cd;
    if (u.dead || st.stun > 0 || u.channel) return;
    // movement goal
    let gx = u.x, gy = u.y, wantMove = false;
    const ranged = u.c.range > 100;
    const crown = this.crown.active ? ARENA.crown : null;
    const nearestE = this.enemies(u).reduce((m, e) => Math.min(m, U.dist(u, e)), 1e9);
    if (u.retreat) { gx = base.x; gy = base.y; wantMove = true; }
    else if (crown && nearestE > tac.crownR && !(T && U.dist(u, T) <= u.c.range + T.r)) { gx = crown.x + (u.id % 3 - 1) * 18; gy = crown.y + ((u.id >> 1) % 3 - 1) * 18; wantMove = Math.hypot(u.x - gx, u.y - gy) > 10; }
    else if (T) {
      const d = U.dist(u, T);
      if (u.c.role === 'Support') {
        const anchor = this.allies(u, false).sort((a, b) => this.hpPct(a) - this.hpPct(b))[0];
        if (anchor && U.dist(u, anchor) > 150) { gx = anchor.x; gy = anchor.y; wantMove = true; }
      }
      if (!wantMove) {
        if (ranged) {
          const threat = this.enemies(u).find(e => e.c.range < 100 && U.dist(u, e) < u.c.range * 0.45);
          if (threat && u.atkT > 0.12) { const td = U.dist(u, threat) || 1; gx = u.x + (u.x - threat.x) / td * 60; gy = u.y + (u.y - threat.y) / td * 60; wantMove = true; }
          else if (d > u.c.range * 0.92) { gx = T.x; gy = T.y; wantMove = true; }
        } else if (d > u.c.range + T.r * 0.6) { gx = T.x; gy = T.y; wantMove = true; }
      }
    } else { gx = ARENA.crown.x + (u.team ? 60 : -60); gy = ARENA.crown.y + (u.id % 3 - 1) * 50; wantMove = Math.hypot(u.x - gx, u.y - gy) > 20; }
    u.moving = wantMove;
    if (wantMove) {
      const spd = u.c.spd * (st.slow > 0 ? 1 - (st.slowF || 0) : 1) * (st.rage > 0 ? 1.25 : 1) * (st.tempo > 0 ? 1.3 : 1) * (u.retreat ? 1.15 : 1);
      const dx = gx - u.x, dy = gy - u.y, dd = Math.hypot(dx, dy) || 1, mv = Math.min(dd, spd * dt);
      u.x += dx / dd * mv; u.y += dy / dd * mv; u.walk += dt * spd / 12;
      if (Math.abs(dx) > 2) u.face = dx > 0 ? 1 : -1;
    }
    if (T && !wantMove) u.face = T.x >= u.x ? 1 : -1;
    // separation & collisions
    for (const o of this.units) {
      if (o === u || o.dead) continue;
      const dx = u.x - o.x, dy = u.y - o.y, dd = Math.hypot(dx, dy), m = u.r + o.r - 4;
      if (dd < m && dd > 0.01) { const push = (m - dd) * 0.5; u.x += dx / dd * push; u.y += dy / dd * push; }
    }
    for (const p of ARENA.pillars) {
      const dx = u.x - p.x, dy = u.y - p.y, dd = Math.hypot(dx, dy), m = p.r + u.r;
      if (dd < m) { const k = dd || 1; u.x = p.x + dx / k * m; u.y = p.y + dy / k * m; if (u.moving) { u.x += -dy / k * 1.5; u.y += dx / k * 1.5; } }
    }
    u.x = U.clamp(u.x, 30, ARENA.W - 30); u.y = U.clamp(u.y, 34, ARENA.H - 30);
    // attack
    if (T && !T.dead && !(T.st.invis > 0) && U.dist(u, T) <= u.c.range + T.r + 4 && u.atkT <= 0) {
      u.atkT = u.c.ai; this.basic(u, T);
    }
  }
  chooseTarget(u) {
    const role = u.c.role;
    let best = null, bs = 1e9;
    for (const e of this.enemies(u)) {
      const d = U.dist(u, e), lo = 1 - this.hpPct(e);
      let s = d;
      if (role === 'Fighter') s = d - lo * 120;
      else if (role === 'Assassin') s = d * 0.7 - lo * 220 - (e.c.range > 100 ? 160 : 0);
      else if (role === 'Marksman' || role === 'Mage') s = d - lo * 90 - (d <= u.c.range ? 80 : 0);
      else if (role === 'Tank') s = d - (e.c.range > 100 ? 40 : 0);
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }
  result() {
    const mvpScore = u => u.stats.k * 3 + u.stats.a * 1.5 - u.stats.d * 1 + u.stats.dmg / 350 + u.stats.heal / 300 + u.stats.taken / 900 + (u.team === this.winner ? 2 : 0);
    const mvp = this.units.slice().sort((a, b) => mvpScore(b) - mvpScore(a))[0];
    return { winner: this.winner, score: this.score.slice(), mvp, units: this.units, crowns: this.crowns.slice(), time: this.t };
  }
  runHeadless() { let n = 0; while (!this.done && n < 4000) { this.step(1 / 15); this.ev.length = 0; n++; } return this.result(); }
}
