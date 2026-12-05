// PixiJS arena renderer. Layers, back to front:
//   background → ground decals → shadows → depth-sorted props & champions →
//   smoke → LIGHTMAP (multiply) → emissive/additive glow & particles → UI overlay.
// The lightmap is re-rendered every frame from an ambient fill plus additive
// light sprites (braziers, crown, bases, spells, projectiles, explosions).
import { Application, BitmapFont, BitmapText, Container, Graphics, RenderTexture, Sprite, Texture } from 'pixi.js';
import { ARENA, type Battle } from '../battle/engine.ts';
import { U, hexNum } from '../core/util.ts';
import { CH } from '../data/champions.ts';
import { paintArena } from './arenaBg.ts';
import { FRAME } from './champArt.ts';
import { SPRITE_RES, frameFor, getChampSprites, type ChampSprites } from './sprites.ts';
import { bannerTexture, tex } from './textures.ts';

const UNIT_SCALE = 1.1; // art units → world px
const AMBIENT = 0x646b98;
const FONT = '"Arial Narrow","Roboto Condensed","Liberation Sans Narrow","Helvetica Neue",Arial,sans-serif';
let fontsReady = false;
function installFonts() {
  if (fontsReady) return; fontsReady = true;
  const chars = [['a', 'z'], ['A', 'Z'], ['0', '9'], ' +-!.,:\'%—'];
  BitmapFont.install({ name: 'BFNum', style: { fontFamily: FONT, fontSize: 40, fontWeight: '900', fill: '#ffffff', stroke: { color: '#0b0812', width: 7, join: 'round' } }, chars, resolution: 1, padding: 6 });
  BitmapFont.install({ name: 'BFName', style: { fontFamily: FONT, fontSize: 24, fontWeight: '800', fill: '#ffffff', stroke: { color: '#0b0812', width: 5, join: 'round' } }, chars, resolution: 1, padding: 4 });
}

export type SoundFn = (k: string, e?: any) => void;
interface Part { sp: Sprite; vx: number; vy: number; g: number; life: number; max: number; size: number; grow: number; spin: number; fadeIn?: number; alpha: number; layer: Container; drag: number }
interface Fx { type: string; x: number; y: number; x2?: number; y2?: number; r?: number; col: number; life: number; max: number; dir?: number; rot?: number; seed?: number; w?: number; fill?: boolean }
interface Light { x: number; y: number; r: number; col: number; life: number; max: number; int: number }
interface UnitGfx { u: any; spr: ChampSprites; body: Sprite; em: Sprite; shadow: Sprite; aura: Sprite; name: BitmapText; z: BitmapText[]; dead: boolean }

export class ArenaView {
  app: Application; root = new Container(); world = new Container();
  bgLayer = new Container(); groundG = new Graphics(); shadowLayer = new Container(); sortLayer = new Container();
  smokeLayer = new Container(); lightSprite: Sprite; lightLayer = new Container(); lightRT: RenderTexture; ambient: Sprite;
  addLayer = new Container(); fxG = new Graphics(); statusAdd = new Graphics(); emLayer = new Container(); partAdd = new Container();
  overlay = new Container(); overlayG = new Graphics(); flashG = new Graphics();
  parts: Part[] = []; pool: Sprite[] = []; fx: Fx[] = []; dynLights: Light[] = []; lightPool: Sprite[] = []; lightIdx = 0;
  nums: { t: BitmapText; vy: number; life: number; max: number }[] = []; numPool: BitmapText[] = [];
  units = new Map<any, UnitGfx>(); doomSkulls = new Map<any, Sprite>(); battle: Battle = null;
  shake = 0; flash = 0; time = 0; banner: any = null; sound: SoundFn; quiet: boolean; cover: boolean; fireAcc = 0;
  props: { crown?: Sprite; crownGlow?: Sprite; crystals: Graphics; banners: Sprite[] } = { crystals: new Graphics(), banners: [] };
  W = 1000; H = 560;

  constructor(app: Application, opts: { sound?: SoundFn; quiet?: boolean; cover?: boolean } = {}) {
    this.app = app; this.sound = opts.sound || (() => {}); this.quiet = !!opts.quiet; this.cover = !!opts.cover;
    installFonts();
    const T = tex();
    this.lightRT = RenderTexture.create({ width: ARENA.W, height: ARENA.H, resolution: 0.5 });
    this.ambient = new Sprite(Texture.WHITE); this.ambient.width = ARENA.W; this.ambient.height = ARENA.H; this.ambient.tint = AMBIENT;
    this.lightLayer.addChild(this.ambient);
    this.lightSprite = new Sprite(this.lightRT); this.lightSprite.blendMode = 'multiply';
    this.sortLayer.sortableChildren = true;
    this.addLayer.blendMode = 'add';
    for (const l of [this.emLayer, this.partAdd]) l.blendMode = 'add';
    this.fxG.blendMode = 'add'; this.statusAdd.blendMode = 'add'; this.props.crystals.blendMode = 'add';
    this.addLayer.addChild(this.emLayer, this.props.crystals, this.statusAdd, this.fxG, this.partAdd);
    this.world.addChild(this.bgLayer, this.groundG, this.shadowLayer, this.sortLayer, this.smokeLayer, this.lightSprite, this.addLayer, this.overlay);
    this.overlay.addChild(this.overlayG);
    this.root.addChild(this.world, this.flashG);
    app.stage.addChild(this.root);
    // static props
    for (const p of ARENA.pillars) {
      const s = new Sprite(T.pillar); s.anchor.set(0.5, 0.9); s.scale.set(0.8); s.position.set(p.x, p.y + 8); s.zIndex = p.y + 10; this.sortLayer.addChild(s);
    }
    for (const [bx, by] of [[60, 60], [940, 60], [60, 500], [940, 500]]) {
      const s = new Sprite(T.brazier); s.anchor.set(0.5, 0.62); s.position.set(bx, by); s.zIndex = by; this.sortLayer.addChild(s);
    }
    this.resize();
  }

  resize() {
    const r = this.app.renderer;
    const w = r.width / r.resolution, h = r.height / r.resolution;
    const sc = (this.cover ? Math.max : Math.min)(w / ARENA.W, h / ARENA.H);
    this.world.scale.set(sc);
    this.world.position.set((w - ARENA.W * sc) / 2, (h - ARENA.H * sc) / 2);
    this.baseX = this.world.position.x; this.baseY = this.world.position.y;
    this.flashG.clear().rect(0, 0, w, h).fill({ color: 0xfff0dc });
    this.flashG.alpha = 0;
  }
  baseX = 0; baseY = 0;

  /** Prepare the scene for a battle (background in team colours, champion sprites). */
  setBattle(b: Battle) {
    this.battle = b;
    // clear old
    for (const g of this.units.values()) { g.body.destroy(); g.em.destroy(); g.shadow.destroy(); g.aura.destroy(); g.name.destroy(); g.z.forEach((z) => z.destroy()); }
    this.units.clear();
    this.doomSkulls.forEach((s) => s.destroy()); this.doomSkulls.clear();
    for (const p of this.parts) this.recycle(p.sp); this.parts = []; this.fx = []; this.dynLights = [];
    for (const n of this.nums) { n.t.visible = false; this.numPool.push(n.t); } this.nums = [];
    this.bgLayer.removeChildren().forEach((c) => c.destroy({ texture: true, textureSource: true }));
    this.props.banners = [];
    const bg = new Sprite(Texture.from(paintArena([b.teams[0].color, b.teams[1].color], 2)));
    bg.width = ARENA.W; bg.height = ARENA.H; this.bgLayer.addChild(bg);
    // team banners on the back wall
    [[150, 0], [290, 0], [710, 1], [850, 1]].forEach(([x, ti]) => {
      const t = b.teams[ti] as any;
      const s = new Sprite(bannerTexture(t.color, t.emblem || 'star')); s.anchor.set(0.5, 0); s.scale.set(0.42); s.position.set(x, 12);
      this.bgLayer.addChild(s); this.props.banners.push(s);
    });
    // crown prop
    const T = tex();
    if (!this.props.crown) {
      this.props.crown = new Sprite(T.crown); this.props.crown.anchor.set(0.5); this.props.crown.scale.set(0.42); this.sortLayer.addChild(this.props.crown);
      this.props.crownGlow = new Sprite(T.light); this.props.crownGlow.anchor.set(0.5); this.props.crownGlow.tint = 0xffd76a; this.emLayer.addChild(this.props.crownGlow);
    }
    for (const u of b.units) this.addUnit(u, b);
    this.time = 0; this.banner = null; this.shake = 0; this.flash = 0;
  }
  addUnit(u: any, b: Battle) {
    const T = tex();
    const spr = getChampSprites(u.c.id, b.teams[u.team].color);
    const body = new Sprite(spr.body[0]); body.anchor.set(FRAME.OX / FRAME.W, FRAME.OY / FRAME.H);
    const em = new Sprite(spr.em[0]); em.anchor.set(FRAME.OX / FRAME.W, FRAME.OY / FRAME.H); em.alpha = 0.7;
    const shadow = new Sprite(T.shadow); shadow.anchor.set(0.5); shadow.width = 46; shadow.height = 18;
    const aura = new Sprite(T.light); aura.anchor.set(0.5); aura.visible = false;
    const name = new BitmapText({ text: u.name, style: { fontFamily: 'BFName', fontSize: 11 } }); name.anchor?.set?.(0.5, 1);
    const z = [0, 1].map((i) => { const t = new BitmapText({ text: i ? 'Z' : 'z', style: { fontFamily: 'BFName', fontSize: i ? 14 : 11 } }); t.tint = 0xff9ad5; t.visible = false; return t; });
    this.sortLayer.addChild(body); this.emLayer.addChild(em, aura); this.shadowLayer.addChild(shadow); this.overlay.addChild(name, ...z);
    this.units.set(u, { u, spr, body, em, shadow, aura, name, z, dead: false });
  }

  // ---------- pools ----------
  sprite(t: Texture, layer: Container): Sprite {
    const s = this.pool.pop() || new Sprite();
    s.texture = t; s.anchor.set(0.5); s.visible = true; s.alpha = 1; s.rotation = 0; s.tint = 0xffffff; s.scale.set(1);
    layer.addChild(s); return s;
  }
  recycle(s: Sprite) { s.parent?.removeChild(s); s.visible = false; if (this.pool.length < 600) this.pool.push(s); else s.destroy(); }
  part(t: Texture, x: number, y: number, o: Partial<Part> & { col?: number; add?: boolean; alpha?: number; rot?: number } = {}) {
    if (this.parts.length > 900) return;
    const layer = o.add === false ? this.smokeLayer : this.partAdd;
    const sp = this.sprite(t, layer); sp.position.set(x, y); sp.tint = o.col ?? 0xffffff; sp.rotation = o.rot || 0;
    const p: Part = { sp, vx: o.vx || 0, vy: o.vy || 0, g: o.g || 0, life: o.life || 0.6, max: o.life || 0.6, size: o.size || 0.3, grow: o.grow ?? 0, spin: o.spin || 0, alpha: o.alpha ?? 1, layer, drag: o.drag || 0, fadeIn: o.fadeIn };
    sp.scale.set(p.size); this.parts.push(p); return p;
  }
  burst(x: number, y: number, col: number, n = 14, sp = 160, life = 0.6, size = 3) {
    const T = tex();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = sp * (0.3 + Math.random());
      this.part(Math.random() < 0.35 ? T.spark : T.dot, x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, g: 160, life: life * (0.6 + Math.random() * 0.6), size: (size / 10) * (0.6 + Math.random()), col, rot: a, drag: 1.5 });
    }
  }
  light(x: number, y: number, r: number, col: number, life: number, int = 1) { this.dynLights.push({ x, y, r, col, life, max: life, int }); }
  num(x: number, y: number, s: string, col: number, size: number, life = 0.9) {
    const t = this.numPool.pop() || new BitmapText({ text: '', style: { fontFamily: 'BFNum', fontSize: 14 } });
    t.text = s; t.style.fontSize = size; t.tint = col; t.visible = true; t.alpha = 1; t.anchor?.set?.(0.5, 1); t.position.set(x, y); t.scale.set(1.35);
    this.overlay.addChild(t); this.nums.push({ t, vy: -38, life, max: life });
  }

  consume(b: Battle) { for (const e of b.ev) this.onEv(e, b); b.ev.length = 0; }
  onEv(e: any, b: Battle) {
    const T = tex(), S = this.quiet ? () => {} : this.sound;
    const C = (s: string) => hexNum(s.length === 4 ? '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3] : s);
    switch (e.k) {
      case 'num': {
        const big = e.big, v = Math.round(e.v);
        this.num(e.x + U.rnd(-8, 8), e.y, (e.heal ? '+' : '') + v, C(e.col), big ? 20 : v > 120 ? 16 : 13);
        break;
      }
      case 'txt': this.num(e.x, e.y, e.s, C(e.col), 13, 1.1); break;
      case 'slash': this.fx.push({ type: 'slash', x: e.x, y: e.y - 16, col: C(e.col), life: 0.2, max: 0.2, dir: e.dir || 1 }); this.burst(e.x, e.y - 16, C(e.col), 5, 100, 0.3, 2); S('hit', e); break;
      case 'dash': this.fx.push({ type: 'streak', x: e.x1, y: e.y1 - 18, x2: e.x2, y2: e.y2 - 18, col: C(e.col), life: 0.32, max: 0.32 }); S('dash'); break;
      case 'ring': this.fx.push({ type: 'ring', x: e.x, y: e.y, r: e.r, col: C(e.col), life: 0.5, max: 0.5 }); this.light(e.x, e.y, e.r * 1.4, C(e.col), 0.4, 0.8); if (e.shake) this.shake = Math.max(this.shake, e.shake); S('ring', e); break;
      case 'spin': this.fx.push({ type: 'spin', x: e.x, y: e.y, r: e.r, col: C(e.col), life: 0.4, max: 0.4 }); S('spin'); break;
      case 'burst': this.burst(e.x, e.y - 16, C(e.col), e.n, 150, 0.6); this.light(e.x, e.y - 10, 90, C(e.col), 0.35, 0.8); S('burst', e); break;
      case 'explode': {
        this.fx.push({ type: 'ring', x: e.x, y: e.y, r: e.r, col: C(e.col), life: 0.5, max: 0.5, fill: true });
        this.burst(e.x, e.y - 8, C(e.col), e.meteor ? 60 : 22, e.meteor ? 340 : 210, 0.85, 4);
        this.burst(e.x, e.y - 8, 0xfff2c0, 10, 130, 0.4, 3);
        for (let i = 0; i < (e.meteor ? 14 : 6); i++) { const a = Math.random() * 7; this.part(T.smoke, e.x + Math.cos(a) * 20, e.y - 6, { add: false, vx: Math.cos(a) * 50, vy: -30 - Math.random() * 30, life: 1.3, size: 0.7, grow: 1.2, col: 0x2a2430, alpha: 0.6 }); }
        this.light(e.x, e.y, e.r * 2.6, C(e.col), e.meteor ? 0.9 : 0.5, 1.6);
        if (e.shake) this.shake = Math.max(this.shake, e.shake);
        if (e.meteor) this.flash = 0.28;
        S(e.meteor ? 'meteor' : 'boom', e); break;
      }
      case 'bolt': this.fx.push({ type: 'bolt', x: e.x1, y: e.y1, x2: e.x2, y2: e.y2, col: C(e.col), life: 0.25, max: 0.25, seed: Math.random() * 100 }); this.light(e.x2, e.y2, 110, C(e.col), 0.25, 1.4); S('zap'); break;
      case 'strike': this.fx.push({ type: 'bolt', x: e.x + U.rnd(-30, 30), y: e.y - 320, x2: e.x, y2: e.y - 10, col: C(e.col), life: 0.35, max: 0.35, seed: Math.random() * 100, w: 4 }); this.burst(e.x, e.y, C(e.col), 14, 170, 0.5); this.light(e.x, e.y, 180, C(e.col), 0.35, 1.8); this.flash = Math.max(this.flash, 0.15); S('thunder'); break;
      case 'healfx': for (let i = 0; i < (e.big ? 14 : 8); i++) this.part(T.plus, e.x + U.rnd(-16, 16), e.y - U.rnd(0, 30), { vy: -50 - Math.random() * 40, life: 0.9, size: 0.32, col: 0x6dffb0 }); this.light(e.x, e.y - 20, 110, 0x6dffb0, 0.6, 1); S('heal'); break;
      case 'death': {
        this.burst(e.x, e.y - 16, C(e.col), 30, 270, 0.9, 4); this.burst(e.x, e.y - 16, 0xffffff, 10, 160, 0.5, 2);
        this.fx.push({ type: 'ring', x: e.x, y: e.y, r: 60, col: C(e.col), life: 0.5, max: 0.5 });
        this.light(e.x, e.y, 160, C(e.col), 0.6, 1.4);
        const u = b.units.find((x) => x.c.id === e.champ && x.dead && Math.abs(x.x - e.x) < 2);
        const g = u && this.units.get(u);
        if (g) { const gh = this.part(g.spr.body[20], e.x, e.y, { add: false, vy: -40, life: 1, size: (UNIT_SCALE / SPRITE_RES), alpha: 0.6 }); if (gh) { gh.sp.anchor.set(FRAME.OX / FRAME.W, FRAME.OY / FRAME.H); gh.sp.scale.x *= u.face; gh.sp.tint = 0xb8c8ff; } }
        this.shake = Math.max(this.shake, 5); S('kill', e); break;
      }
      case 'spawn': this.fx.push({ type: 'ring', x: e.x, y: e.y, r: 40, col: C(e.col), life: 0.6, max: 0.6, fill: true }); this.burst(e.x, e.y - 10, C(e.col), 12, 90, 0.6, 2.5); this.light(e.x, e.y, 120, C(e.col), 0.6, 1); S('spawn'); break;
      case 'ult': this.banner = { s: e.name, who: e.u.name, col: e.col, team: e.u.team, life: 1.6, champ: e.u.c.id }; this.fx.push({ type: 'ring', x: e.x, y: e.y, r: 54, col: C(e.col), life: 0.5, max: 0.5 }); this.light(e.x, e.y - 20, 200, C(e.col), 0.8, 1.6); this.burst(e.x, e.y - 30, C(e.col), 16, 120, 0.7, 3); S('ult', e); break;
      case 'skill': this.fx.push({ type: 'cast', x: e.x, y: e.y, col: C(e.col), life: 0.35, max: 0.35 }); this.num(e.x, e.y - 62, e.name, C(e.col), 10, 0.9); this.light(e.x, e.y - 20, 100, C(e.col), 0.4, 1); S('skill', e); break;
      case 'smoke': for (let i = 0; i < 26; i++) { const a = Math.random() * 7, v = 30 + Math.random() * 60; this.part(T.smoke, e.x, e.y - 12, { add: false, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5, life: 1.3, size: 0.4 + Math.random() * 0.3, grow: 0.8, col: 0x4a5844, alpha: 0.7, drag: 1.2 }); } S('smoke'); break;
      case 'reap': this.fx.push({ type: 'reap', x: e.x, y: e.y - 18, col: 0xc9b2ff, life: 0.5, max: 0.5 }); this.light(e.x, e.y, 140, 0x9d7bff, 0.5, 1.4); this.shake = Math.max(this.shake, 6); S('reap'); break;
      case 'flurry': for (let i = 0; i < 5; i++) this.fx.push({ type: 'slash', x: e.x + U.rnd(-12, 12), y: e.y - 16 + U.rnd(-12, 12), col: C(e.col), life: 0.2 + i * 0.05, max: 0.2 + i * 0.05, dir: i % 2 ? 1 : -1, rot: Math.random() * 3 }); this.shake = Math.max(this.shake, 4); S('flurry'); break;
      case 'shieldhit': this.fx.push({ type: 'ring', x: e.x, y: e.y - 20, r: 24, col: 0xcfe8ff, life: 0.2, max: 0.2 }); S('shieldhit'); break;
      case 'shake': this.shake = Math.max(this.shake, e.v); break;
      case 'crownspawn': this.banner = { s: 'THE CROWN HAS APPEARED', col: '#ffd76a', life: 1.8, center: true }; this.burst(ARENA.crown.x, ARENA.crown.y - 30, 0xffd76a, 30, 180, 0.9, 3); this.light(ARENA.crown.x, ARENA.crown.y, 260, 0xffd76a, 1, 1.6); S('crownspawn'); break;
      case 'crowntaken': this.banner = { s: b.teams[e.team].name + ' SEIZE THE CROWN  +2', col: b.teams[e.team].color, life: 2, center: true }; this.burst(ARENA.crown.x, ARENA.crown.y - 20, 0xffd76a, 60, 320, 1, 4); this.light(ARENA.crown.x, ARENA.crown.y, 320, 0xffd76a, 1, 2); this.shake = 6; S('crowntaken', e); break;
      case 'overtime': this.banner = { s: 'OVERTIME — NEXT POINT WINS', col: '#ff5a6e', life: 2.2, center: true }; S('overtime'); break;
      case 'end': S('end'); break;
    }
  }

  update(dt: number) {
    this.time += dt;
    for (const p of this.parts) {
      p.life -= dt;
      if (p.drag) { p.vx *= 1 - Math.min(1, p.drag * dt); p.vy *= 1 - Math.min(1, p.drag * dt * 0.5); }
      p.vy += p.g * dt; p.sp.x += p.vx * dt; p.sp.y += p.vy * dt; p.sp.rotation += p.spin * dt;
      const k = Math.max(0, p.life / p.max);
      if (p.grow) p.sp.scale.set(p.size * (1 + (1 - k) * p.grow) * Math.sign(p.sp.scale.x || 1), p.size * (1 + (1 - k) * p.grow));
      p.sp.alpha = p.alpha * Math.min(1, k * 1.6);
    }
    for (let i = this.parts.length - 1; i >= 0; i--) if (this.parts[i].life <= 0) { this.recycle(this.parts[i].sp); this.parts.splice(i, 1); }
    for (const f of this.fx) f.life -= dt;
    this.fx = this.fx.filter((f) => f.life > 0);
    for (const l of this.dynLights) l.life -= dt;
    this.dynLights = this.dynLights.filter((l) => l.life > 0);
    for (const n of this.nums) { n.life -= dt; n.t.y += n.vy * dt; n.vy *= 1 - dt * 1.5; const k = n.life / n.max; n.t.alpha = Math.min(1, k * 2.5); const pop = 1 + Math.max(0, (k - 0.82) * 3); n.t.scale.set(pop); }
    for (let i = this.nums.length - 1; i >= 0; i--) if (this.nums[i].life <= 0) { const t = this.nums[i].t; t.visible = false; this.numPool.push(t); this.nums.splice(i, 1); }
    this.shake = Math.max(0, this.shake - dt * 25); this.flash = Math.max(0, this.flash - dt);
    if (this.banner) { this.banner.life -= dt; if (this.banner.life <= 0) this.banner = null; }
    // ambient brazier fire
    const T = tex();
    this.fireAcc += dt * 40;
    while (this.fireAcc > 1) {
      this.fireAcc--;
      const [bx, by] = U.pick([[60, 60], [940, 60], [60, 500], [940, 500]]);
      this.part(T.flame, bx + U.rnd(-8, 8), by - 12, { vy: -40 - Math.random() * 30, vx: U.rnd(-6, 6), life: 0.45 + Math.random() * 0.25, size: 0.45 + Math.random() * 0.3, grow: -0.6, col: Math.random() < 0.5 ? 0xff8a2e : 0xffc04a });
    }
  }

  draw(b: Battle) {
    const T = tex(), t = this.time;
    if (b !== this.battle) this.setBattle(b);
    // shake
    this.world.position.set(this.baseX + (Math.random() - 0.5) * this.shake * this.world.scale.x, this.baseY + (Math.random() - 0.5) * this.shake * this.world.scale.y);
    this.flashG.alpha = this.flash;
    const gG = this.groundG.clear(), sA = this.statusAdd.clear(), fx = this.fxG.clear(), oG = this.overlayG.clear();
    this.lightIdx = 0;
    // banners sway
    this.props.banners.forEach((s, i) => { s.skew.x = Math.sin(t * 1.3 + i) * 0.04; });
    // ---- static lights ----
    [[60, 60], [940, 60], [60, 500], [940, 500]].forEach(([x, y], i) => this.addLight(x, y - 10, 170 + Math.sin(t * 9 + i * 2) * 10 + Math.sin(t * 23 + i) * 6, 0xff9a40, 1.05));
    [0, 1].forEach((ti) => this.addLight(ARENA.bases[ti].x, ARENA.bases[ti].y, 190, hexNum(b.teams[ti].color), 0.55));
    // pillar crystals
    const cr = this.props.crystals.clear();
    ARENA.pillars.forEach((p, i) => {
      const pulse = 0.65 + Math.sin(t * 2 + p.x) * 0.3, cy = p.y + 8 - 77;
      cr.poly([p.x, cy - 14, p.x + 6, cy, p.x, cy + 14, p.x - 6, cy]).fill({ color: 0x7fe8ff, alpha: pulse });
      cr.poly([p.x, cy - 8, p.x + 3, cy, p.x, cy + 8, p.x - 3, cy]).fill({ color: 0xffffff, alpha: pulse * 0.8 });
      this.addLight(p.x, cy + 30, 95, 0x7fe8ff, 0.6 * pulse);
    });
    // ---- crown ----
    const crown = b.crown, cxy = ARENA.crown;
    this.props.crown.visible = crown.active; this.props.crownGlow.visible = crown.active;
    if (crown.active) {
      const cy = cxy.y - 30 - Math.sin(t * 3) * 4;
      this.props.crown.position.set(cxy.x, cy); this.props.crown.zIndex = cxy.y + 1; this.props.crown.rotation = Math.sin(t * 1.7) * 0.06;
      this.props.crownGlow.position.set(cxy.x, cy); this.props.crownGlow.scale.set(1.3 + Math.sin(t * 4) * 0.1); this.props.crownGlow.alpha = 0.55;
      gG.circle(cxy.x, cxy.y, 66).fill({ color: 0xffd76a, alpha: 0.08 + Math.sin(t * 3) * 0.03 });
      [0, 1].forEach((ti) => { if (crown.prog[ti] > 0) this.arc(gG, cxy.x, cxy.y, 64, -Math.PI / 2, -Math.PI / 2 + (ti ? -1 : 1) * Math.PI * 2 * Math.min(1, crown.prog[ti] / 3.5), ti === 1).stroke({ width: 7, color: hexNum(b.teams[ti].color), alpha: 0.95 }); });
      this.addLight(cxy.x, cxy.y - 10, 220, 0xffd76a, 1.2);
      if (Math.random() < 0.3) this.part(T.star, cxy.x + U.rnd(-30, 30), cy + U.rnd(-10, 20), { vy: -30, life: 0.8, size: 0.18, col: 0xffe9a0, spin: 2 });
    } else this.addLight(cxy.x, cxy.y, 90, 0xffd76a, 0.25);
    // ---- zones ----
    const liveDoom = new Set();
    for (const z of b.zones) {
      if (z.kind === 'meteor') {
        const k = z.t / z.dur;
        gG.circle(z.x, z.y, z.r).stroke({ width: 3, color: 0xff5a1e, alpha: 0.9 });
        gG.circle(z.x, z.y, z.r * k).fill({ color: 0xff5a1e, alpha: 0.12 + k * 0.25 });
        const my = z.y - 400 * (1 - k), mx = z.x - 200 * (1 - k);
        fx.circle(mx, my, 20).fill({ color: 0xff7a1e, alpha: 0.9 }); fx.circle(mx, my, 11).fill({ color: 0xfff1b0 });
        fx.moveTo(mx, my).lineTo(mx - 60, my - 120).stroke({ width: 16, color: 0xffaa3c, alpha: 0.35 });
        this.part(T.flame, mx + U.rnd(-8, 8), my + U.rnd(-8, 8), { vx: -60, vy: -110, life: 0.4, size: 0.6, grow: 0.5, col: 0xff7a1e });
        this.addLight(mx, my, 160, 0xff7a1e, 1.4); this.addLight(z.x, z.y, z.r * 1.4, 0xff5a1e, 0.5 + k);
        if (!z._snd) { z._snd = true; if (!this.quiet) this.sound('meteorfall'); }
      } else if (z.kind === 'blizzard') {
        gG.circle(z.x, z.y, z.r).fill({ color: 0xbef0ff, alpha: 0.18 }); gG.circle(z.x, z.y, z.r).stroke({ width: 2, color: 0xe0f8ff, alpha: 0.5 });
        if (Math.random() < 0.9) this.part(T.snow, z.x + U.rnd(-z.r, z.r) * 0.9, z.y + U.rnd(-z.r, z.r) * 0.7 - 40, { vy: 60, vx: 40, life: 0.8, size: 0.5, spin: 3, col: 0xffffff });
        this.addLight(z.x, z.y, z.r * 1.5, 0xbef0ff, 0.7);
      } else if (z.kind === 'doom') {
        const k = z.t / z.dur;
        liveDoom.add(z);
        sA.circle(z.x, z.y - 18, 30 - k * 14).stroke({ width: 2.5, color: 0xff5fd2, alpha: 0.9 });
        let sk = this.doomSkulls.get(z);
        if (!sk) { sk = new Sprite(T.skull); sk.anchor.set(0.5); sk.tint = 0xff5fd2; this.emLayer.addChild(sk); this.doomSkulls.set(z, sk); }
        sk.position.set(z.x, z.y - 74 + Math.sin(t * 8) * 2); sk.scale.set(0.45 + k * 0.25); sk.alpha = 0.6 + Math.sin(t * 20) * 0.3 * k;
        this.addLight(z.x, z.y - 20, 90, 0xff5fd2, 0.6 + k);
      }
    }
    for (const [z, s] of this.doomSkulls) if (!liveDoom.has(z)) { s.destroy(); this.doomSkulls.delete(z); }
    // ---- units ----
    for (const [u, g] of this.units) this.drawUnit(u, g, b, gG, sA, oG);
    // ---- projectiles ----
    for (const p of b.projs) {
      if (p.delay > 0) continue;
      const col = hexNum(p.col), a = p.ang || 0, ca = Math.cos(a), sa = Math.sin(a);
      if (p.kind === 'arrow' || p.kind === 'snipe') {
        const L = p.kind === 'snipe' ? 70 : 16;
        fx.moveTo(p.x - ca * L, p.y - sa * L).lineTo(p.x, p.y).stroke({ width: p.kind === 'snipe' ? 5 : 2.2, color: col, alpha: 0.9 });
        fx.circle(p.x, p.y, p.kind === 'snipe' ? 4 : 2.2).fill({ color: 0xffffff });
        this.addLight(p.x, p.y, p.kind === 'snipe' ? 120 : 45, col, 0.8);
      } else if (p.kind === 'bullet') {
        fx.moveTo(p.x - ca * 14, p.y - sa * 14).lineTo(p.x, p.y).stroke({ width: 3, color: 0xfff3b0 }); this.addLight(p.x, p.y, 50, 0xffd27a, 0.7);
      } else if (p.kind === 'rocket') {
        fx.circle(p.x, p.y, 4).fill({ color: 0xffffff }); this.part(T.dot, p.x - ca * 8, p.y - sa * 8, { life: 0.35, size: 0.5, grow: 1, col: 0xff8a2e });
        if (Math.random() < 0.5) this.part(T.smoke, p.x - ca * 10, p.y - sa * 10, { add: false, life: 0.6, size: 0.25, grow: 1.5, col: 0x5a5560, alpha: 0.5 });
        this.addLight(p.x, p.y, 70, 0xff8a2e, 0.9);
      } else if (p.kind === 'fireball') {
        fx.circle(p.x, p.y, 14).fill({ color: 0xff7a1e, alpha: 0.55 }); fx.circle(p.x, p.y, 8).fill({ color: 0xffb14a }); fx.circle(p.x, p.y, 4).fill({ color: 0xfff6c0 });
        this.part(T.flame, p.x + U.rnd(-4, 4), p.y + U.rnd(-4, 4), { vx: -ca * 60, vy: -sa * 60 - 20, life: 0.35, size: 0.55, grow: -0.5, col: 0xff8a1e, rot: a + Math.PI / 2 });
        this.addLight(p.x, p.y, 140, 0xff7a1e, 1.3);
      } else if (p.kind === 'lance') {
        fx.poly([p.x + ca * 12, p.y + sa * 12, p.x - ca * 14 - sa * 5, p.y - sa * 14 + ca * 5, p.x - ca * 14 + sa * 5, p.y - sa * 14 - ca * 5]).fill({ color: 0xe9fbff });
        this.part(T.snow, p.x, p.y, { life: 0.4, size: 0.35, spin: 4, col: 0xbff3ff }); this.addLight(p.x, p.y, 100, 0xbff3ff, 1);
      } else {
        fx.circle(p.x, p.y, 7).fill({ color: col, alpha: 0.45 }); fx.circle(p.x, p.y, 3.5).fill({ color: 0xffffff, alpha: 0.9 });
        this.part(T.dot, p.x, p.y, { life: 0.25, size: 0.3, col }); this.addLight(p.x, p.y, 70, col, 0.9);
      }
    }
    // ---- fx shapes ----
    for (const f of this.fx) this.drawFx(f, fx);
    // ---- dynamic lights ----
    for (const l of this.dynLights) this.addLight(l.x, l.y, l.r, l.col, l.int * (l.life / l.max));
    for (let i = this.lightIdx; i < this.lightPool.length; i++) this.lightPool[i].visible = false;
    this.app.renderer.render({ container: this.lightLayer, target: this.lightRT, clear: true, clearColor: [0, 0, 0, 1] });
  }
  /** Pixi v8 arcs continue the current path; start each at its own first point. */
  arc(g: Graphics, x: number, y: number, r: number, a0: number, a1: number, ccw = false) { return g.moveTo(x + Math.cos(a0) * r, y + Math.sin(a0) * r).arc(x, y, r, a0, a1, ccw); }
  addLight(x: number, y: number, r: number, col: number, int: number) {
    let s = this.lightPool[this.lightIdx];
    if (!s) { s = new Sprite(tex().light); s.anchor.set(0.5); s.blendMode = 'add'; this.lightLayer.addChild(s); this.lightPool.push(s); }
    this.lightIdx++;
    s.visible = true; s.position.set(x, y); s.width = s.height = r * 2; s.tint = col; s.alpha = Math.min(1, int);
  }

  drawUnit(u: any, g: UnitGfx, b: Battle, gG: Graphics, sA: Graphics, oG: Graphics) {
    const st = u.st, tcol = hexNum(b.teams[u.team].color), t = this.time;
    const vis = !u.dead;
    g.body.visible = g.em.visible = g.shadow.visible = g.name.visible = vis;
    g.aura.visible = false; g.z.forEach((z) => (z.visible = false));
    if (!vis) return;
    const fi = frameFor(u, t);
    g.body.texture = g.spr.body[fi]; g.em.texture = g.spr.em[fi];
    const s = UNIT_SCALE * (u.face < 0 ? -1 : 1);
    g.body.scale.set(s / SPRITE_RES, UNIT_SCALE / SPRITE_RES); g.em.scale.set(s, UNIT_SCALE);
    g.body.position.set(u.x, u.y); g.em.position.set(u.x, u.y); g.body.zIndex = u.y;
    g.shadow.position.set(u.x, u.y + 1);
    // tint / alpha states
    let tint = 0xffffff;
    if (st.slow > 0) tint = 0xb8dcff;
    if (u.hurt > 0) tint = u.hurt > 0.1 ? 0xff7a7a : 0xffb0b0;
    if (st.cursed > 0 && u.hurt <= 0) tint = 0xffb8ea;
    g.body.tint = tint;
    const a = st.invis > 0 ? 0.35 : 1; g.body.alpha = a; g.em.alpha = 0.7 * a; g.shadow.alpha = a;
    // team ring + crown buff
    gG.ellipse(u.x, u.y, 20, 8).stroke({ width: 2.5, color: tcol, alpha: 0.9 });
    gG.ellipse(u.x, u.y, 20, 8).fill({ color: tcol, alpha: 0.15 });
    if (b.crownBuff[u.team] > b.t) gG.ellipse(u.x, u.y, 24, 10).stroke({ width: 1.5, color: 0xffd76a, alpha: 0.85 });
    const cy = u.y - 28;
    if (st.rage > 0) { g.aura.visible = true; g.aura.position.set(u.x, cy); g.aura.width = g.aura.height = 86 + Math.sin(t * 12) * 6; g.aura.tint = 0xff3020; g.aura.alpha = 0.55; if (Math.random() < 0.3) this.part(tex().flame, u.x + U.rnd(-12, 12), u.y - U.rnd(0, 40), { vy: -60, life: 0.4, size: 0.3, col: 0xff4a2e }); }
    if (st.tempo > 0) for (let i = 0; i < 3; i++) { const an = t * 5 + i * 2.1; sA.circle(u.x + Math.cos(an) * 18, cy + 6 + Math.sin(an) * 6, 2.4).fill({ color: 0xffe08a }); }
    if (u.channel) sA.circle(u.x, cy, 28 * (u.channel.t / 0.9) + 5).stroke({ width: 1.5, color: 0xffffff, alpha: 0.9 });
    this.addLight(u.x, u.y - 24, 75, 0xfff2e0, 0.38 * a);
    if (u.cast > 0) this.addLight(u.x, cy, 110, hexNum(u.c.look.acc), u.cast * 2);
    if (st.poison > 0 && Math.random() < 0.15) this.part(tex().dot, u.x + U.rnd(-10, 10), u.y - U.rnd(10, 40), { vy: -30, life: 0.7, size: 0.25, col: 0xb6ff5c });
    if (st.cursed > 0) { const sx = u.x + 15, sy = u.y - 58; sA.poly([sx, sy - 6, sx + 2, sy - 2, sx + 6, sy, sx + 2, sy + 2, sx, sy + 6, sx - 2, sy + 2, sx - 6, sy, sx - 2, sy - 2]).fill({ color: 0xff5fd2 }); }
    if (st.shield > 0) { sA.ellipse(u.x, cy, 24, 34).fill({ color: 0x7ab8ff, alpha: 0.12 + Math.sin(t * 6) * 0.03 }); sA.ellipse(u.x, cy, 24, 34).stroke({ width: 2, color: 0xcfe8ff, alpha: 0.8 }); }
    if (st.inv > 0) { sA.ellipse(u.x, cy, 27, 37).fill({ color: 0xffe98c, alpha: 0.2 }); sA.ellipse(u.x, cy, 27, 37).stroke({ width: 3, color: 0xffe98c, alpha: 0.95 }); this.addLight(u.x, cy, 120, 0xffe98c, 0.9); }
    if (st.parry > 0) this.arc(sA, u.x, cy, 25, t * 8, t * 8 + 2).stroke({ width: 2.5, color: 0xffffff });
    if (st.stun > 0) {
      if (st.sleep > 0) { const off = (t * 20) % 10; g.z[0].visible = g.z[1].visible = true; g.z[0].position.set(u.x + 10, u.y - 66 - off); g.z[1].position.set(u.x + 17, u.y - 76 - off); }
      else for (let i = 0; i < 3; i++) { const an = t * 6 + i * 2.1, sx = u.x + Math.cos(an) * 13, sy = u.y - 68 + Math.sin(an) * 4; sA.poly([sx, sy - 4, sx + 1.2, sy - 1.2, sx + 4, sy, sx + 1.2, sy + 1.2, sx, sy + 4, sx - 1.2, sy + 1.2, sx - 4, sy, sx - 1.2, sy - 1.2]).fill({ color: 0xffe66b }); }
    }
    // HP bar + name (unlit overlay)
    const w = 46, y = u.y - 92, pct = Math.max(0, u.hp / u.maxHp);
    oG.roundRect(u.x - w / 2 - 1.5, y - 1.5, w + 3, 8, 3).fill({ color: 0x080a14, alpha: 0.85 });
    oG.rect(u.x - w / 2, y, w * pct, 5).fill({ color: tcol });
    oG.rect(u.x - w / 2, y, w * pct, 1.6).fill({ color: 0xffffff, alpha: 0.35 });
    if (st.shield > 0) oG.rect(u.x - w / 2 + w * pct, y, Math.min(w * (1 - pct), (w * st.shield) / u.maxHp) || 0, 5).fill({ color: 0xffffff, alpha: 0.85 });
    for (let i = 1; i < 4; i++) oG.rect(u.x - w / 2 + (w * i) / 4, y, 1, 5).fill({ color: 0x000000, alpha: 0.4 });
    if (u.ul <= 0) oG.circle(u.x + w / 2 + 5, y + 2.5, 2.6).fill({ color: 0xff9ad5 });
    g.name.position.set(u.x, y - 2);
  }

  drawFx(f: Fx, g: Graphics) {
    const k = f.life / f.max;
    switch (f.type) {
      case 'slash': {
        const r0 = (f.rot || 0) + (f.dir > 0 ? -0.6 : 0.6);
        const a0 = r0 - 1.2 + (1 - k), a1 = r0 + 1.2 - (1 - k) * 0.5;
        this.arc(g, f.x, f.y, 18, a0, a1).stroke({ width: 5 * k + 1.5, color: f.col, alpha: k });
        this.arc(g, f.x, f.y, 18, a0 + 0.2, a1 - 0.2).stroke({ width: 1.5, color: 0xffffff, alpha: k });
        break;
      }
      case 'streak':
        g.moveTo(f.x, f.y).lineTo(f.x2, f.y2).stroke({ width: 14 * k, color: f.col, alpha: k * 0.6, cap: 'round' });
        g.moveTo(f.x, f.y).lineTo(f.x2, f.y2).stroke({ width: 4 * k, color: 0xffffff, alpha: k, cap: 'round' });
        break;
      case 'ring': {
        const rr = f.r * (1.15 - k * 0.5);
        g.ellipse(f.x, f.y, rr, rr * 0.55).stroke({ width: 4 * k + 1, color: f.col, alpha: k });
        if (f.fill) g.ellipse(f.x, f.y, rr, rr * 0.55).fill({ color: f.col, alpha: k * 0.3 });
        break;
      }
      case 'spin': {
        const rot = (1 - k) * 12;
        for (let i = 0; i < 3; i++) this.arc(g, f.x, f.y - 16, f.r * 0.7, rot + i * 2.1, rot + i * 2.1 + 1.2).stroke({ width: 5, color: f.col, alpha: k });
        break;
      }
      case 'bolt': {
        const n = 8, pts: number[] = [f.x, f.y];
        for (let i = 1; i < n; i++) { const tt = i / n; pts.push(U.lerp(f.x, f.x2, tt) + Math.sin(f.seed + i * 3 + this.time * 40) * 10, U.lerp(f.y, f.y2, tt) + Math.cos(f.seed + i * 5) * 8); }
        pts.push(f.x2, f.y2);
        g.poly(pts, false).stroke({ width: (f.w || 2.5) * 2.4, color: f.col, alpha: k * 0.5 });
        g.poly(pts, false).stroke({ width: f.w || 2.5, color: 0xffffff, alpha: k });
        break;
      }
      case 'cast': g.ellipse(f.x, f.y, 26 * (1.4 - k), 10 * (1.4 - k)).stroke({ width: 2, color: f.col, alpha: k }); break;
      case 'reap': this.arc(g, f.x, f.y, 30, -2.5 + (1 - k) * 3, -0.5 + (1 - k) * 3).stroke({ width: 6, color: f.col, alpha: k }); break;
    }
  }

  /** Victory confetti in the winner's colour and gold. */
  celebrate(color: string) {
    const T = tex(), cols = [hexNum(color), 0xffd76a, 0xffffff, 0xfff0a0];
    for (let i = 0; i < 160; i++) {
      const x = Math.random() * ARENA.W, y = -20 - Math.random() * 200;
      this.part(Math.random() < 0.5 ? T.star : T.spark, x, y, { vx: U.rnd(-40, 40), vy: U.rnd(60, 160), g: 40, life: 3 + Math.random() * 2, size: 0.12 + Math.random() * 0.2, spin: U.rnd(-6, 6), col: U.pick(cols), rot: Math.random() * 6 });
    }
    this.light(ARENA.W / 2, ARENA.H / 2, 600, 0xffd76a, 1.5, 0.8);
  }
  destroy() {
    this.app.stage.removeChild(this.root);
    this.root.destroy({ children: true });
    this.lightLayer.destroy({ children: true });
    this.lightRT.destroy(true);
  }
}
