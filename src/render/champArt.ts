// Procedural champion painter. Every champion is drawn from code with Canvas 2D:
// a chibi skeleton (legs with 2-bone IK, torso, two arms, big head) posed per
// animation frame, dressed per champion, then outlined. A separate "emissive"
// pass draws only glowing parts (orbs, eyes, runes) so the renderer can add them
// on top of the scene lighting.
import { CH } from '../data/champions.ts';
import { mix, rgba, shade } from '../core/util.ts';

export interface Pose {
  bob: number; dx: number; stride: number; lift: number; lean: number;
  armF: number; armB: number; elbF: number; elbB: number; wRot: number;
  glow: number; circle: number; draw: number; flash: number; smear: number;
  squash: number; cape: number; blink: boolean; hurt: number;
}
export const BASE_POSE: Pose = {
  bob: 0, dx: 0, stride: 0, lift: 0, lean: 0, armF: 0.35, armB: -0.15, elbF: 0.5, elbB: 0.3, wRot: 0.35,
  glow: 0.25, circle: 0, draw: 0, flash: 0, smear: 0, squash: 1, cape: 0, blink: false, hurt: 0,
};

type Style = 'plate' | 'rock' | 'fur' | 'scale' | 'coat' | 'wraith' | 'wrap' | 'tunic' | 'jacket' | 'robe' | 'vest' | 'leafy';
interface Spec { style: Style; skin: string; hair: string; hairStyle: string; eye: string; brow?: number; robe?: boolean; float?: boolean; glowEyes?: boolean; beard?: boolean }
const SPEC: Record<string, Spec> = {
  bulwark: { style: 'plate', skin: '#f2c9a2', hair: '#7a4e2c', hairStyle: 'short', eye: '#3a6fd8' },
  golem: { style: 'rock', skin: '#9a8b76', hair: '#9a8b76', hairStyle: 'none', eye: '#5ef0c8', glowEyes: true },
  berserker: { style: 'fur', skin: '#e9b48c', hair: '#d8742c', hairStyle: 'wild', eye: '#5a3a1e', brow: 1, beard: true },
  lancer: { style: 'scale', skin: '#e8bf98', hair: '#2c2c3a', hairStyle: 'short', eye: '#2a8a6a' },
  duelist: { style: 'coat', skin: '#f0cfae', hair: '#2b1d16', hairStyle: 'ponytail', eye: '#7a2a2a', brow: 0.4 },
  shade: { style: 'wraith', skin: '#1a1528', hair: '#1a1528', hairStyle: 'none', eye: '#b49bff', glowEyes: true, float: true, robe: true },
  viper: { style: 'wrap', skin: '#e6c39c', hair: '#6fae3a', hairStyle: 'spiky', eye: '#c6ff4a', brow: 0.6 },
  ranger: { style: 'tunic', skin: '#efc8a0', hair: '#a0582c', hairStyle: 'short', eye: '#3e7a2e' },
  gunner: { style: 'jacket', skin: '#e9c09a', hair: '#e8c26a', hairStyle: 'spiky', eye: '#3a5aa8' },
  pyro: { style: 'robe', skin: '#f0c8a4', hair: '#ff6a2e', hairStyle: 'wild', eye: '#ff8a1e', robe: true, brow: 0.5 },
  frost: { style: 'robe', skin: '#dcefff', hair: '#e8f6ff', hairStyle: 'long', eye: '#5ad0ff', robe: true },
  storm: { style: 'robe', skin: '#e9d7c4', hair: '#f4f7ff', hairStyle: 'none', eye: '#7fe8ff', robe: true },
  hexer: { style: 'robe', skin: '#dcbcd9', hair: '#3a1840', hairStyle: 'long', eye: '#ff5fd2', robe: true },
  cleric: { style: 'robe', skin: '#f2d2b0', hair: '#c9a36a', hairStyle: 'short', eye: '#6a5a2a', robe: true },
  bard: { style: 'vest', skin: '#eec39c', hair: '#5a3424', hairStyle: 'curly', eye: '#7a3a5a' },
  warden: { style: 'leafy', skin: '#c99e7a', hair: '#3a2a1a', hairStyle: 'long', eye: '#2a8a8a', beard: true },
};

/** Painter wraps a 2D context. In emissive mode ordinary fills become black
 *  (so the body still occludes glows behind it) and only glow() paints colour. */
class Painter {
  constructor(public c: CanvasRenderingContext2D, public em: boolean, public res: number) {}
  fill(s: string | CanvasGradient) { this.c.shadowBlur = 0; this.c.fillStyle = this.em ? '#000' : s; }
  stroke(s: string | CanvasGradient, w: number) { this.c.shadowBlur = 0; this.c.strokeStyle = this.em ? '#000' : s; this.c.lineWidth = w; }
  glow(col: string, blur = 6) { this.c.fillStyle = col; this.c.shadowColor = col; this.c.shadowBlur = this.em ? blur * this.res * 1.15 : blur * this.res * 0.5; }
  glowStroke(col: string, w: number, blur = 6) { this.c.strokeStyle = col; this.c.lineWidth = w; this.c.shadowColor = col; this.c.shadowBlur = this.em ? blur * this.res * 1.6 : blur * this.res * 0.5; }
  noGlow() { this.c.shadowBlur = 0; }
  lin(x0: number, y0: number, x1: number, y1: number, stops: [number, string][]): string | CanvasGradient {
    if (this.em) return '#000';
    const g = this.c.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, s]) => g.addColorStop(o, s)); return g;
  }
  rad(x: number, y: number, r0: number, r1: number, stops: [number, string][]): string | CanvasGradient {
    if (this.em) return '#000';
    const g = this.c.createRadialGradient(x, y, r0, x, y, r1); stops.forEach(([o, s]) => g.addColorStop(o, s)); return g;
  }
  // shapes (path only)
  ell(x: number, y: number, rx: number, ry: number, rot = 0) { const c = this.c; c.beginPath(); c.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, Math.PI * 2); }
  circ(x: number, y: number, r: number) { this.ell(x, y, r, r); }
  rr(x: number, y: number, w: number, h: number, r: number | number[]) { const c = this.c; c.beginPath(); c.roundRect(x, y, w, h, r); }
  poly(pts: number[]) { const c = this.c; c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); }
  cap(x1: number, y1: number, x2: number, y2: number, w: number) {
    const c = this.c, a = Math.atan2(y2 - y1, x2 - x1), r = w / 2;
    c.beginPath(); c.arc(x1, y1, r, a + Math.PI / 2, a - Math.PI / 2); c.arc(x2, y2, r, a - Math.PI / 2, a + Math.PI / 2); c.closePath();
  }
  f() { this.c.fill(); } s() { this.c.stroke(); }
}

const HIP_Y = -15, SHOULDER_Y = -31, HEAD_Y = -46, HEAD_R = 12.5;
const ARM_L1 = 8.5, ARM_L2 = 7.5, LEG_L = 8.6;

function ik(hx: number, hy: number, fx: number, fy: number, a: number, b: number) {
  let dx = fx - hx, dy = fy - hy, d = Math.hypot(dx, dy);
  const maxD = a + b - 0.05; if (d > maxD) { fx = hx + (dx / d) * maxD; fy = hy + (dy / d) * maxD; dx = fx - hx; dy = fy - hy; d = maxD; }
  const base = Math.atan2(dy, dx), off = Math.acos(Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))));
  const ang = base - off; // knee bends forward (+x)
  return { kx: hx + Math.cos(ang) * a, ky: hy + Math.sin(ang) * a, fx, fy };
}
function limb(sx: number, sy: number, a: number, bend: number, l1: number, l2: number) {
  const ex = sx + Math.sin(a) * l1, ey = sy + Math.cos(a) * l1, a2 = a + bend;
  return { ex, ey, hx: ex + Math.sin(a2) * l2, hy: ey + Math.cos(a2) * l2, a2 };
}

export function drawChampion(ctx: CanvasRenderingContext2D, id: string, pose: Pose, opt: { em?: boolean; res?: number; team?: string } = {}) {
  const ch = CH[id], L = ch.look, S = SPEC[id], P = new Painter(ctx, !!opt.em, opt.res || 2);
  const body = L.body, acc = L.acc, team = opt.team || '#7c86b8';
  const c = ctx;
  c.save();
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.translate(pose.dx, 0);
  // squash & stretch around feet
  c.scale(1 / Math.sqrt(pose.squash), pose.squash);

  const bob = pose.bob, hipY = HIP_Y - bob;
  const lean = pose.lean;
  const floatY = S.float ? 4 + Math.sin(pose.cape * 2) * 1.2 : 0;

  // ---------- legs ----------
  const legs = [
    { side: -1, hx: -3.8, ph: -pose.stride, dark: true },
    { side: 1, hx: 3.2, ph: pose.stride, dark: false },
  ];
  const drawLeg = (lg) => {
    if (S.float) return;
    const footX = lg.hx + lg.ph * 6.5 + 1, footY = -Math.max(0, lg.ph > 0 ? pose.lift : 0) * 3;
    const k = ik(lg.hx, hipY, footX, footY - 1.5, LEG_L, LEG_L);
    const pants = lg.dark ? shade(body, -0.55) : shade(body, -0.38);
    const boot = lg.dark ? '#1d1622' : '#2c2230';
    P.fill(pants); P.cap(lg.hx, hipY, k.kx, k.ky, 6.6); P.f(); P.cap(k.kx, k.ky, k.fx, k.fy, 6); P.f();
    // boot
    P.fill(P.lin(k.fx - 3, k.fy - 4, k.fx + 4, k.fy + 2, [[0, shade(boot, 0.25)], [1, boot]]));
    P.rr(k.fx - 3.6, k.fy - 4.2, 8.6, 5.6, [2.4, 3.2, 2.2, 1.6]); P.f();
    P.fill(lg.dark ? shade(acc, -0.5) : shade(acc, -0.2)); P.rr(k.fx - 3.6, k.fy - 4.6, 7, 1.6, 0.8); P.f();
  };

  // ---------- upper body transform ----------
  const upper = (fn: () => void) => { c.save(); c.translate(0, hipY - floatY); c.rotate(lean); c.translate(0, -HIP_Y); fn(); c.restore(); };
  const shF = { x: 6.5, y: SHOULDER_Y }, shB = { x: -6, y: SHOULDER_Y };
  const armB = limb(shB.x, shB.y, pose.armB, pose.elbB, ARM_L1, ARM_L2);
  const armF = limb(shF.x, shF.y, pose.armF, pose.elbF, ARM_L1, ARM_L2);

  // ---------- cape (team colour) ----------
  const drawCape = () => {
    if (id === 'golem' || id === 'shade') return;
    const w = pose.cape, flow = 3 + Math.sin(w) * 2 + pose.stride * 1.5;
    const g = P.lin(-4, -32, -14, -6, [[0, shade(team, 0.1)], [0.6, shade(team, -0.25)], [1, shade(team, -0.5)]]);
    P.fill(g);
    c.beginPath(); c.moveTo(-6, -33); c.quadraticCurveTo(-15 - flow, -22, -15 - flow * 1.4, -6 + Math.sin(w + 1) * 1.5);
    c.lineTo(-10 - flow, -4 + Math.sin(w + 2)); c.lineTo(-5 - flow * 0.6, -6 + Math.sin(w + 3));
    c.quadraticCurveTo(-2, -18, 4, -33); c.closePath(); c.fill();
    P.fill(rgba('#ffffff', 0.12)); c.beginPath(); c.moveTo(-5, -32); c.quadraticCurveTo(-11 - flow, -21, -12 - flow * 1.2, -8); c.lineTo(-10 - flow, -8); c.quadraticCurveTo(-8, -20, -3, -32); c.fill();
  };

  // ---------- arm drawing ----------
  const drawArm = (a, sh, dark: boolean, front: boolean) => {
    const sleeve = dark ? shade(body, -0.35) : shade(body, -0.1);
    const skin = dark ? shade(S.skin, -0.25) : S.skin;
    const bare = id === 'berserker' || id === 'golem';
    if (id === 'golem') {
      P.fill(dark ? shade(S.skin, -0.35) : shade(S.skin, -0.1)); P.cap(sh.x, sh.y, a.ex, a.ey, 7.5); P.f(); P.cap(a.ex, a.ey, a.hx, a.hy, 7); P.f();
      return;
    }
    if (id === 'shade') {
      P.fill(dark ? '#120e1e' : '#231c38'); P.cap(sh.x, sh.y, a.ex, a.ey, 6.5); P.f(); P.cap(a.ex, a.ey, a.hx, a.hy, 6); P.f();
      return;
    }
    P.fill(bare ? skin : sleeve); P.cap(sh.x, sh.y, a.ex, a.ey, 5.8); P.f();
    P.fill(bare ? skin : (S.robe ? sleeve : skin)); P.cap(a.ex, a.ey, a.hx, a.hy, 5.2); P.f();
    if (S.robe) { // flared sleeve cuff
      P.fill(shade(body, dark ? -0.45 : -0.2)); P.ell(a.ex + (a.hx - a.ex) * 0.55, a.ey + (a.hy - a.ey) * 0.55, 3.8, 3.2, a.a2); P.f();
      P.fill(dark ? shade(acc, -0.4) : acc); P.ell(a.ex + (a.hx - a.ex) * 0.7, a.ey + (a.hy - a.ey) * 0.7, 3.4, 1.1, -a.a2 + Math.PI / 2); P.f();
    } else if (!bare) { P.fill(dark ? shade(acc, -0.45) : shade(acc, -0.15)); P.cap(a.ex + (a.hx - a.ex) * 0.55, a.ey + (a.hy - a.ey) * 0.55, a.ex + (a.hx - a.ex) * 0.75, a.ey + (a.hy - a.ey) * 0.75, 5.8); P.f(); }
    if (id === 'berserker') { P.fill(dark ? '#5a3020' : '#7a4428'); P.cap(a.ex + (a.hx - a.ex) * 0.35, a.ey + (a.hy - a.ey) * 0.35, a.ex + (a.hx - a.ex) * 0.8, a.ey + (a.hy - a.ey) * 0.8, 6); P.f(); }
    if (front && (id === 'bulwark' || id === 'lancer')) { // pauldron
      P.fill(P.lin(sh.x - 6, sh.y - 6, sh.x + 6, sh.y + 4, [[0, shade(body, 0.45)], [1, shade(body, -0.25)]]));
      P.ell(sh.x + 0.5, sh.y + 0.5, 6.4, 5, -0.2); P.f();
      P.fill(rgba('#ffffff', 0.35)); P.ell(sh.x - 1, sh.y - 1.6, 3, 1.4, -0.3); P.f();
    }
  };
  const drawHand = (a, dark: boolean) => {
    if (id === 'golem') {
      P.fill(P.rad(a.hx - 1.5, a.hy - 1.5, 1, 7, [[0, shade(S.skin, dark ? -0.1 : 0.2)], [1, shade(S.skin, dark ? -0.5 : -0.3)]])); P.circ(a.hx, a.hy, 6.2); P.f();
      P.glow(acc, 4); P.poly([a.hx - 1, a.hy - 2, a.hx + 2.5, a.hy - 0.5, a.hx - 0.5, a.hy + 1.5]); P.f(); P.noGlow();
      return;
    }
    if (id === 'shade') { P.fill('#2a2244'); P.circ(a.hx, a.hy, 2.8); P.f(); return; }
    const glove = id === 'bulwark' || id === 'lancer' ? shade(body, dark ? -0.2 : 0.15) : id === 'duelist' || id === 'gunner' || id === 'viper' ? '#3a2a24' : null;
    P.fill(glove ? (dark ? shade(glove, -0.3) : glove) : dark ? shade(S.skin, -0.25) : S.skin); P.circ(a.hx, a.hy, 3.2); P.f();
  };

  // ---------- torso ----------
  const drawTorso = () => {
    const top = SHOULDER_Y - 3, bot = HIP_Y + 1;
    const lit = shade(body, 0.28), mid = body, dk = shade(body, -0.4);
    const g = P.lin(-12, top, 12, bot, [[0, lit], [0.55, mid], [1, dk]]);
    if (S.robe) {
      // long robe from shoulders to ankles with swaying hem
      const sw = pose.stride * 2.4, hemY = S.float ? -2 + Math.sin(pose.cape * 2) : -2.5;
      const rg = P.lin(-14, top, 14, 0, [[0, lit], [0.5, mid], [1, dk]]);
      P.fill(rg);
      c.beginPath(); c.moveTo(-9, top + 1); c.quadraticCurveTo(-11, -18, -14 + sw * 0.5, hemY);
      if (S.float) { for (let i = 0; i <= 6; i++) { const x = -14 + sw * 0.5 + i * (28 / 6); c.lineTo(x, hemY + (i % 2 ? 6 + Math.sin(pose.cape * 3 + i) * 2 : 1)); } }
      else c.quadraticCurveTo(0, hemY + 2.5, 13 + sw * 0.5, hemY);
      c.quadraticCurveTo(11, -18, 9, top + 1); c.quadraticCurveTo(0, top - 2, -9, top + 1); c.closePath(); c.fill();
      // fold shading
      P.fill(rgba('#000000', 0.18)); c.beginPath(); c.moveTo(1, -20); c.quadraticCurveTo(-2 + sw, -10, -4 + sw * 0.6, hemY + 1); c.lineTo(-1 + sw * 0.6, hemY + 1.5); c.quadraticCurveTo(1 + sw, -10, 3, -20); c.fill();
      if (!S.float) { P.fill(acc); c.beginPath(); c.moveTo(-14 + sw * 0.5, hemY - 0.2); c.quadraticCurveTo(0, hemY + 2.3, 13 + sw * 0.5, hemY - 0.2); c.lineTo(13 + sw * 0.5, hemY - 2); c.quadraticCurveTo(0, hemY + 0.5, -13.5 + sw * 0.5, hemY - 2); c.fill(); }
      if (id !== 'shade') {
        // V-neck trim and sash
        P.fill(acc); P.poly([-5, top + 1, 0, top + 9, 5, top + 1, 3, top + 1, 0, top + 6, -3, top + 1]); P.f();
        P.fill(shade(acc, -0.25)); P.rr(-9.5, -18.5, 19, 3.2, 1.5); P.f();
        P.fill(shade(acc, -0.4)); P.poly([2, -16, 6, -6, 3, -7, 0, -16]); P.f();
        // runes on the hem
        for (let i = 0; i < 3; i++) { P.glow(acc, 3); P.circ(-6 + i * 6, hemY - 4.5, 0.9); P.f(); }
        P.noGlow();
      } else {
        // wraith: tattered with glowing rune
        P.glow(acc, 5); P.poly([0, -24, 2, -20, 0, -16, -2, -20]); P.f(); P.noGlow();
      }
      return;
    }
    // non-robe torso shape
    P.fill(g);
    c.beginPath(); c.moveTo(-10, top + 1); c.quadraticCurveTo(-12.5, -22, -9.5, bot); c.lineTo(9.5, bot); c.quadraticCurveTo(12.5, -22, 10, top + 1); c.quadraticCurveTo(0, top - 2.5, -10, top + 1); c.closePath(); c.fill();
    switch (S.style) {
      case 'plate': {
        P.fill(P.lin(0, top, 0, bot, [[0, shade(body, 0.55)], [1, shade(body, -0.1)]])); P.rr(-7, top + 2, 14, 11, 4); P.f();
        P.stroke(shade(body, -0.5), 0.8); c.beginPath(); c.moveTo(-8, -22); c.quadraticCurveTo(0, -20.5, 8, -22); c.moveTo(-8.5, -18.5); c.quadraticCurveTo(0, -17, 8.5, -18.5); c.stroke();
        P.fill(acc); [-5, 5].forEach((x) => { P.circ(x, top + 4, 0.9); P.f(); });
        P.fill(rgba('#ffffff', 0.5)); P.ell(-3, top + 4, 3, 1.4, -0.2); P.f();
        P.fill(acc); P.poly([0, top + 4, 2.6, top + 7, 0, top + 11, -2.6, top + 7]); P.f();
        break;
      }
      case 'rock': {
        P.fill(P.rad(-3, -28, 2, 16, [[0, shade(S.skin, 0.25)], [1, shade(S.skin, -0.35)]]));
        P.poly([-12, -33, -4, -36, 8, -35, 13, -27, 11, -16, 0, -13, -11, -16, -13, -25]); P.f();
        P.stroke(shade(S.skin, -0.55), 0.9); c.beginPath(); c.moveTo(-8, -32); c.lineTo(-3, -26); c.lineTo(-6, -20); c.moveTo(6, -33); c.lineTo(3, -25); c.lineTo(7, -18); c.stroke();
        P.glowStroke(acc, 1.3, 5); c.beginPath(); c.moveTo(-3, -26); c.lineTo(3, -25); c.moveTo(-6, -20); c.lineTo(-2, -17); c.stroke();
        P.glow(acc, 7); P.poly([-1, -31, 2, -28, -1, -24, -3, -28]); P.f(); P.noGlow();
        // moss
        P.fill('#5f7a3a'); P.ell(-8, -33.5, 4, 1.6, -0.2); P.f(); P.ell(9, -33, 3, 1.3, 0.3); P.f();
        break;
      }
      case 'fur': {
        P.fill(P.lin(0, top, 0, bot, [[0, shade(S.skin, 0.15)], [1, shade(S.skin, -0.2)]])); c.beginPath(); c.moveTo(-8, top + 2); c.quadraticCurveTo(0, top + 14, 8, top + 2); c.lineTo(8, -20); c.lineTo(-8, -20); c.fill();
        P.stroke(shade(S.skin, -0.35), 0.7); c.beginPath(); c.moveTo(-4, -26); c.quadraticCurveTo(-1, -24, 0, -27); c.quadraticCurveTo(1, -24, 4, -26); c.stroke();
        P.fill('#5a3a22'); c.beginPath(); c.moveTo(-9, top + 3); c.lineTo(7, -19); c.lineTo(9, -21); c.lineTo(-7, top + 1); c.fill();
        P.fill('#c9c2b0'); for (let i = 0; i < 7; i++) { const x = -11 + i * 3.6; P.poly([x, top + 2, x + 2, top - 3.5 - (i % 2) * 1.5, x + 4, top + 2.5]); P.f(); }
        P.fill(shade(body, -0.1)); P.rr(-10, -19, 20, 5, 1.5); P.f();
        P.fill(acc); P.circ(0, -16.5, 2); P.f();
        break;
      }
      case 'scale': {
        P.stroke(shade(body, -0.45), 0.7);
        for (let r = 0; r < 4; r++) for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(-8 + i * 4 + (r % 2) * 2, top + 4 + r * 3.4, 2.1, 0.2, Math.PI - 0.2); c.stroke(); }
        P.fill(acc); P.rr(-10, -19, 20, 3, 1.4); P.f(); P.circ(0, -17.5, 1.8); P.f();
        P.fill(shade(acc, -0.3)); P.poly([-3, top, 0, top + 3, 3, top, 0, top - 1]); P.f();
        break;
      }
      case 'coat': {
        P.fill(shade(body, -0.25)); c.beginPath(); c.moveTo(-9, -17); c.lineTo(-12 - pose.stride, -6); c.lineTo(-6 - pose.stride, -6); c.lineTo(-4, -17); c.fill();
        P.fill('#f6f1e6'); P.poly([-3, top + 1, 0, top + 9, 3, top + 1]); P.f();
        P.fill(acc); P.poly([-4, top + 1, -1.2, top + 11, -6, -19, -9, top + 3]); P.f(); P.poly([4, top + 1, 1.2, top + 11, 6, -19, 9, top + 3]); P.f();
        P.fill('#d8b25a'); [-24, -21, -18].forEach((y) => { P.circ(2.8, y, 0.8); P.f(); });
        P.fill('#3a2a24'); P.rr(-10, -18.5, 20, 2.6, 1); P.f();
        break;
      }
      case 'wrap': {
        P.stroke(shade(body, -0.5), 1); for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(-10, top + 3 + i * 4); c.lineTo(10, top + 1 + i * 4 + 2); c.stroke(); }
        P.fill(shade(acc, -0.35)); c.beginPath(); c.moveTo(-10, top + 2); c.lineTo(8, -18); c.lineTo(10, -20); c.lineTo(-8, top); c.fill();
        P.fill('#2b3a1e'); P.rr(-10, -19, 20, 3, 1.4); P.f();
        P.glow(acc, 3); P.circ(-6, -17.5, 1); P.f(); P.noGlow();
        break;
      }
      case 'tunic': {
        P.fill(shade(body, 0.15)); P.poly([-4, top + 1, 0, top + 6, 4, top + 1]); P.f();
        P.fill('#6a4626'); c.beginPath(); c.moveTo(-9, top + 2); c.lineTo(8, -19); c.lineTo(9.5, -21); c.lineTo(-7, top); c.fill();
        P.fill('#4a3018'); P.rr(-10, -19, 20, 3.2, 1.4); P.f(); P.fill(acc); P.rr(-1.5, -19.4, 3, 4, 0.6); P.f();
        // tunic skirt
        P.fill(shade(body, -0.15)); P.poly([-10, -16, 10, -16, 11 + pose.stride, -10, -11 + pose.stride, -10]); P.f();
        break;
      }
      case 'jacket': {
        P.fill(shade(body, -0.25)); P.poly([-1, top + 1, 1, top + 1, 2, bot, -2, bot]); P.f();
        P.fill('#d9d0c0'); P.poly([-3, top + 1, 0, top + 5, 3, top + 1]); P.f();
        P.fill(acc); c.beginPath(); c.moveTo(-9, top + 0.5); c.quadraticCurveTo(0, top + 6, 9, top + 0.5); c.lineTo(8, top - 2); c.quadraticCurveTo(0, top + 2, -8, top - 2); c.fill(); // scarf
        P.fill(shade(acc, -0.2)); P.poly([-6, top + 2, -9, top + 9 + pose.stride, -5, top + 8, -4, top + 3]); P.f();
        P.fill('#3a2a1a'); P.rr(-10, -19, 20, 3, 1.2); P.f(); P.fill('#c9a04a'); P.rr(5, -20, 3, 4.5, 0.8); P.f();
        P.fill('#2a1e14'); P.rr(-9, -18, 5, 5, 1); P.f();
        break;
      }
      case 'vest': {
        for (let i = 0; i < 3; i++) { P.fill(i % 2 ? shade(acc, -0.1) : shade(body, 0.1)); P.rr(-9 + i * 6.2, top + 2, 5, 13, 2); P.f(); }
        P.fill('#f4ecd8'); P.ell(0, top + 1.5, 6, 2.6); P.f(); P.fill('#e2d6bc'); for (let i = 0; i < 5; i++) { P.circ(-4 + i * 2, top + 2.5, 1.2); P.f(); }
        P.fill('#4a2234'); P.rr(-10, -19, 20, 3, 1.3); P.f(); P.fill(acc); P.circ(0, -17.5, 1.5); P.f();
        break;
      }
      case 'leafy': {
        P.fill('#6a5236'); P.rr(-10, -19, 20, 3, 1.3); P.f();
        P.fill(shade(body, 0.3)); for (let i = 0; i < 4; i++) { P.ell(-7 + i * 4.5, top + 3 + (i % 2) * 2, 3, 1.6, 0.6); P.f(); }
        P.glow(acc, 4); P.circ(0, -25, 1.6); P.f(); P.noGlow();
        P.stroke(shade(acc, -0.4), 0.6); c.beginPath(); c.arc(0, -25, 3, 0, Math.PI * 2); c.stroke();
        break;
      }
    }
  };

  // ---------- head ----------
  const drawHead = () => {
    const hx = 2, hy = HEAD_Y;
    if (id === 'golem') {
      P.fill(P.rad(hx - 3, hy - 4, 2, 15, [[0, shade(S.skin, 0.3)], [1, shade(S.skin, -0.35)]]));
      P.poly([hx - 12, hy + 7, hx - 11, hy - 8, hx + 1, hy - 13, hx + 12, hy - 6, hx + 12, hy + 8, hx + 2, hy + 10]); P.f();
      P.stroke(shade(S.skin, -0.55), 0.9); c.beginPath(); c.moveTo(hx - 6, hy - 10); c.lineTo(hx - 3, hy - 3); c.lineTo(hx - 7, hy + 3); c.stroke();
      P.fill('#14100c'); P.rr(hx + 2, hy - 2, 9, 4.2, 1.5); P.f();
      P.glow(acc, 7); P.circ(hx + 5, hy, 1.6); P.f(); P.circ(hx + 9, hy, 1.4); P.f(); P.noGlow();
      drawHat(P, c, L.hat, acc, hx, hy, id, pose); return;
    }
    if (id === 'shade') {
      // hood with void face
      P.fill(P.lin(hx - 12, hy - 14, hx + 12, hy + 10, [[0, '#3a2f5c'], [1, '#120e1e']]));
      c.beginPath(); c.moveTo(hx - 13, hy + 9); c.quadraticCurveTo(hx - 15, hy - 16, hx - 1, hy - 18); c.quadraticCurveTo(hx + 15, hy - 14, hx + 14, hy + 9); c.quadraticCurveTo(hx, hy + 13, hx - 13, hy + 9); c.fill();
      P.fill('#05040a'); P.ell(hx + 3, hy + 1, 8.5, 8.5); P.f();
      P.glow(acc, 8); P.ell(hx + 2.5, hy, 1.9, 1.3); P.f(); P.ell(hx + 8, hy, 1.7, 1.2); P.f(); P.noGlow();
      P.fill(rgba('#9d7bff', 0.25)); c.beginPath(); c.moveTo(hx - 12, hy - 6); c.quadraticCurveTo(hx - 6, hy - 16, hx + 2, hy - 17); c.lineTo(hx + 1, hy - 15); c.quadraticCurveTo(hx - 6, hy - 13, hx - 11, hy - 4); c.fill();
      return;
    }
    // back hair
    if (S.hairStyle === 'long' || S.hairStyle === 'ponytail' || S.hairStyle === 'curly') {
      P.fill(shade(S.hair, -0.2));
      if (S.hairStyle === 'ponytail') { c.beginPath(); c.moveTo(hx - 9, hy - 6); c.quadraticCurveTo(hx - 20, hy - 2 + pose.stride, hx - 17, hy + 12); c.quadraticCurveTo(hx - 13, hy + 2, hx - 6, hy - 1); c.fill(); }
      else if (S.hairStyle === 'long') { c.beginPath(); c.moveTo(hx - 11, hy - 4); c.quadraticCurveTo(hx - 15, hy + 10, hx - 9, hy + 16); c.lineTo(hx + 1, hy + 12); c.lineTo(hx - 2, hy); c.fill(); }
      else { P.circ(hx - 8, hy + 4, 5); P.f(); P.circ(hx - 10, hy - 3, 5); P.f(); }
    }
    // face
    P.fill(P.rad(hx + 3, hy - 3, 2, HEAD_R + 2, [[0, shade(S.skin, 0.18)], [0.7, S.skin], [1, shade(S.skin, -0.22)]]));
    P.circ(hx, hy, HEAD_R); P.f();
    // ear
    P.fill(shade(S.skin, -0.12)); P.ell(hx - 4, hy + 1, 2.4, 3.2); P.f();
    // cheek blush
    P.fill(rgba('#ff6a6a', 0.22)); P.ell(hx + 8.5, hy + 5, 2.4, 1.4); P.f();
    // eyes
    const eyeY = hy + 1.5;
    if (L.hat !== 'mask' || true) {
      if (pose.blink || pose.hurt > 0.5) {
        P.stroke('#2a1a1a', 1.1); c.beginPath(); c.moveTo(hx + 2.5, eyeY); c.lineTo(hx + 6, eyeY + (pose.hurt > 0.5 ? -1 : 0.5)); c.moveTo(hx + 8.5, eyeY); c.lineTo(hx + 11, eyeY + (pose.hurt > 0.5 ? -1 : 0.5)); c.stroke();
      } else {
        P.fill('#ffffff'); P.ell(hx + 4.3, eyeY, 2.4, 3.1); P.f(); P.ell(hx + 9.6, eyeY, 1.9, 2.8); P.f();
        if (S.glowEyes) P.glow(S.eye, 5); else P.fill(S.eye);
        P.ell(hx + 4.9, eyeY + 0.3, 1.6, 2.3); P.f(); P.ell(hx + 10, eyeY + 0.3, 1.3, 2.1); P.f(); P.noGlow();
        P.fill('#120c14'); P.ell(hx + 5.1, eyeY + 0.5, 0.8, 1.3); P.f(); P.ell(hx + 10.2, eyeY + 0.5, 0.7, 1.2); P.f();
        P.fill('#ffffff'); P.circ(hx + 4.4, eyeY - 0.9, 0.7); P.f(); P.circ(hx + 9.6, eyeY - 0.9, 0.55); P.f();
      }
      // brows
      const br = S.brow || 0;
      P.stroke(shade(S.hair, -0.35), 1.1); c.beginPath(); c.moveTo(hx + 2.2, eyeY - 4.2 + br * 0.4); c.lineTo(hx + 6.4, eyeY - 4.4 + br * 1.4); c.moveTo(hx + 8.2, eyeY - 4.2 + br * 1.4); c.lineTo(hx + 11.4, eyeY - 4.4 + br * 0.4); c.stroke();
    }
    // mouth
    P.stroke(shade(S.skin, -0.55), 0.9); c.beginPath();
    if (pose.hurt > 0.5) { c.ellipse(hx + 7.5, hy + 7.4, 1.2, 1.4, 0, 0, Math.PI * 2); }
    else if (pose.glow > 0.7 || pose.smear > 0.5) { c.moveTo(hx + 6, hy + 7); c.quadraticCurveTo(hx + 7.6, hy + 9, hx + 9.4, hy + 7); }
    else { c.moveTo(hx + 6.2, hy + 7.4); c.quadraticCurveTo(hx + 7.6, hy + 8.4, hx + 9.2, hy + 7.2); }
    c.stroke();
    if (S.beard) {
      P.fill(shade(S.hair, -0.1)); c.beginPath(); c.moveTo(hx - 3, hy + 4); c.quadraticCurveTo(hx + 1, hy + 15, hx + 8, hy + 13); c.quadraticCurveTo(hx + 12, hy + 11, hx + 11, hy + 8); c.quadraticCurveTo(hx + 7, hy + 10, hx + 4, hy + 8); c.closePath(); c.fill();
    }
    // front hair
    if (S.hairStyle !== 'none') {
      const hg = P.lin(hx - 10, hy - 12, hx + 8, hy, [[0, shade(S.hair, 0.25)], [1, shade(S.hair, -0.2)]]);
      P.fill(hg);
      c.beginPath(); c.arc(hx - 0.5, hy - 1.5, HEAD_R + 0.6, Math.PI * 0.92, Math.PI * 1.98);
      if (S.hairStyle === 'spiky' || S.hairStyle === 'wild') { c.lineTo(hx + 12, hy - 2); c.lineTo(hx + 9, hy - 5); c.lineTo(hx + 8, hy - 1); c.lineTo(hx + 5, hy - 6); c.lineTo(hx + 3, hy - 2); c.lineTo(hx, hy - 6); c.lineTo(hx - 4, hy - 1); }
      else { c.quadraticCurveTo(hx + 10, hy - 4, hx + 6, hy - 6); c.quadraticCurveTo(hx + 3, hy - 2, hx - 1, hy - 5); c.quadraticCurveTo(hx - 5, hy - 1, hx - 8, hy + 2); }
      c.closePath(); c.fill();
      if (S.hairStyle === 'wild' || S.hairStyle === 'spiky') { for (let i = 0; i < 4; i++) { const a = Math.PI * (1.05 + i * 0.22); P.poly([hx + Math.cos(a) * 11, hy - 2 + Math.sin(a) * 11, hx + Math.cos(a + 0.12) * 18, hy - 2 + Math.sin(a + 0.12) * 18, hx + Math.cos(a + 0.25) * 11, hy - 2 + Math.sin(a + 0.25) * 11]); P.f(); } }
      P.fill(rgba('#ffffff', 0.28)); c.beginPath(); c.ellipse(hx - 3, hy - 10, 5, 1.6, -0.35, 0, Math.PI * 2); c.fill();
    }
    drawHat(P, c, L.hat, acc, hx, hy, id, pose);
  };

  // ---------- weapon ----------
  const drawWeaponAt = (hx: number, hy: number, rot: number) => drawWeapon(P, c, L.weapon, acc, hx, hy, rot, pose, id);

  // ===== compose in depth order =====
  if (pose.circle > 0) drawMagicCircle(P, c, acc, pose.circle, pose.cape);
  drawLeg(legs[0]);
  upper(drawCape);
  upper(() => {
    drawArm(armB, shB, true, false);
    drawHand(armB, true);
    if (L.weapon === 'daggers') drawWeapon(P, c, 'dagger2', acc, armB.hx, armB.hy, pose.armB * 0.8 + 0.2, pose, id);
    if (L.weapon === 'bow') drawWeapon(P, c, 'bow', acc, armB.hx, armB.hy, 0, pose, id);
    if (id === 'ranger') { // quiver on back
      P.fill('#6a4626'); P.rr(-12, -36, 5, 15, 2); P.f();
      P.fill('#e9d8a6'); for (let i = 0; i < 3; i++) { P.poly([-11.5 + i * 1.6, -36, -10.7 + i * 1.6, -40, -9.9 + i * 1.6, -36]); P.f(); }
    }
  });
  drawLeg(legs[1]);
  upper(() => {
    drawTorso();
    drawHead();
    drawArm(armF, shF, false, true);
    if (L.weapon !== 'bow') drawWeaponAt(armF.hx, armF.hy, pose.wRot);
    drawHand(armF, false);
    if (L.weapon === 'bow') drawBowString(P, c, armB, armF, pose);
    if (L.weapon === 'shield') drawWeapon(P, c, 'shieldFront', acc, armF.hx, armF.hy, pose.wRot, pose, id);
    if (pose.glow > 0.05 && L.weapon !== 'bow' && L.weapon !== 'gun') { P.glow(acc, 6); c.globalAlpha = Math.min(1, pose.glow); P.circ(armB.hx, armB.hy, 1.5 + pose.glow * 2.2); P.f(); c.globalAlpha = 1; P.noGlow(); }
  });
  if (pose.smear > 0) drawSmear(P, c, L.weapon, acc, pose.smear, armF);
  c.restore();
}

function drawMagicCircle(P: Painter, c: CanvasRenderingContext2D, acc: string, k: number, t: number) {
  c.save(); c.globalAlpha = Math.min(1, k);
  P.glowStroke(acc, 1.2, 6); c.beginPath(); c.ellipse(0, -1, 20 * k + 4, (20 * k + 4) * 0.36, 0, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.ellipse(0, -1, 14 * k + 3, (14 * k + 3) * 0.36, 0, 0, Math.PI * 2); c.stroke();
  for (let i = 0; i < 6; i++) { const a = t * 1.3 + (i * Math.PI) / 3; P.glow(acc, 4); c.beginPath(); c.arc(Math.cos(a) * (17 * k + 3.5), -1 + Math.sin(a) * (17 * k + 3.5) * 0.36, 0.9, 0, Math.PI * 2); c.fill(); }
  P.noGlow(); c.restore();
}
function drawSmear(P: Painter, c: CanvasRenderingContext2D, w: string, acc: string, k: number, arm) {
  if (['bow', 'gun', 'staff_fire', 'staff_ice', 'staff_storm', 'staff_hex', 'lute', 'totem'].includes(w)) return;
  c.save(); c.translate(0, -15); c.globalAlpha = 0.55 * k;
  const r = w === 'lance' || w === 'scythe' ? 30 : w === 'fist' || w === 'shield' ? 16 : 24;
  P.glowStroke(mix(acc, '#ffffff', 0.6), 3.2 * k, 8);
  c.beginPath(); c.arc(4, -14, r, -1.9, 0.5); c.stroke();
  c.globalAlpha = 0.3 * k; c.lineWidth = 7 * k; c.beginPath(); c.arc(4, -14, r - 3, -1.6, 0.3); c.stroke();
  P.noGlow(); c.restore();
}
function drawBowString(P: Painter, c: CanvasRenderingContext2D, armB, armF, pose: Pose) {
  // bow is held by the back hand; the string is pulled by the front hand
  const bx = armB.hx, by = armB.hy, top = { x: bx + 1, y: by - 13 }, bot = { x: bx + 1, y: by + 13 };
  const px = bx - 3 - pose.draw * 9, py = by;
  P.stroke('rgba(240,240,255,0.85)', 0.6); c.beginPath(); c.moveTo(top.x, top.y); c.lineTo(px, py); c.lineTo(bot.x, bot.y); c.stroke();
  if (pose.draw > 0.2) { // nocked arrow
    P.stroke('#8b5a2b', 1); c.beginPath(); c.moveTo(px, py); c.lineTo(bx + 9, by); c.stroke();
    P.fill('#e8eef7'); P.poly([bx + 12, by, bx + 8.5, by - 1.6, bx + 8.5, by + 1.6]); P.f();
  }
  if (pose.flash > 0) { P.glow('#fff3c4', 6); c.globalAlpha = pose.flash; P.circ(bx + 12, by, 2.5); P.f(); c.globalAlpha = 1; P.noGlow(); }
}

function drawWeapon(P: Painter, c: CanvasRenderingContext2D, w: string, acc: string, x: number, y: number, rot: number, pose: Pose, id: string) {
  c.save(); c.translate(x, y); c.rotate(rot);
  const metal = (x0: number, x1: number) => P.lin(x0, 0, x1, 0, [[0, '#f4f8ff'], [0.5, '#b9c4d4'], [1, '#6f7c92']]);
  const orb = (oy: number, r: number, col: string) => {
    const k = 0.6 + pose.glow * 0.8;
    P.glow(col, 8 + pose.glow * 10); P.circ(0, oy, r * (0.85 + pose.glow * 0.35)); P.f();
    P.noGlow(); if (!P.em) { P.fill(rgba('#ffffff', 0.75)); P.circ(-r * 0.3, oy - r * 0.3, r * 0.35); P.f(); }
    if (pose.glow > 0.6) { c.globalAlpha = (pose.glow - 0.6) * 2; P.glowStroke(col, 0.8, 6); c.beginPath(); c.arc(0, oy, r * 1.8 * k, 0, Math.PI * 2); c.stroke(); c.globalAlpha = 1; P.noGlow(); }
  };
  const shaft = (y0: number, y1: number, col: string, wd = 2.6) => { P.fill(P.lin(-wd / 2, 0, wd / 2, 0, [[0, shade(col, 0.3)], [1, shade(col, -0.35)]])); P.rr(-wd / 2, y1, wd, y0 - y1, wd / 2); P.f(); };
  switch (w) {
    case 'shield': break; // drawn as shieldFront after the hand
    case 'shieldFront': {
      c.rotate(-rot); c.translate(3, -1);
      P.fill(P.lin(-9, -12, 9, 12, [[0, '#eef3fb'], [0.5, '#b8c6dc'], [1, '#5c6d8a']]));
      P.poly([0, -13, 10, -10, 9.5, 4, 0, 13, -9.5, 4, -10, -10]); P.f();
      P.stroke('#3c4a64', 1.2); c.stroke();
      P.fill('#3e5f9e'); P.poly([0, -10, 7.5, -8, 7, 3, 0, 10, -7, 3, -7.5, -8]); P.f();
      P.fill(acc); P.poly([0, -7, 2, -1, 0, 6, -2, -1]); P.f(); P.rr(-5, -2, 10, 2.4, 1); P.f();
      P.fill(rgba('#ffffff', 0.45)); P.poly([-8, -9, -2, -11.5, -1, -10, -7, -7]); P.f();
      break;
    }
    case 'fist': break;
    case 'axe': {
      shaft(6, -24, '#6b4a2b', 2.8);
      P.fill('#3a2a1a'); P.rr(-1.8, -3, 3.6, 5, 1); P.f();
      P.fill(metal(-1, 14)); c.beginPath(); c.moveTo(1, -23); c.quadraticCurveTo(15, -30, 14, -12); c.quadraticCurveTo(8, -15, 1, -14); c.closePath(); c.fill();
      P.fill(metal(-12, 0)); c.beginPath(); c.moveTo(-1, -22); c.quadraticCurveTo(-9, -24, -8, -15); c.quadraticCurveTo(-4, -16, -1, -16); c.closePath(); c.fill();
      P.stroke('#4a5060', 0.7); c.beginPath(); c.moveTo(13.6, -27); c.quadraticCurveTo(15.5, -20, 14, -12); c.stroke();
      P.fill(acc); P.circ(0, -19, 1.6); P.f();
      break;
    }
    case 'lance': {
      shaft(12, -36, '#7a5a2a', 2.8);
      P.fill(acc); P.rr(-2.4, -8, 4.8, 3, 1); P.f();
      P.fill(P.lin(-4, -40, 4, -40, [[0, shade(acc, 0.4)], [1, shade(acc, -0.3)]])); P.poly([-3.6, -35, 0, -50, 3.6, -35, 0, -32]); P.f();
      P.fill(shade(acc, -0.4)); P.rr(-4, -35.5, 8, 2, 1); P.f();
      // pennant
      P.fill('#c0303e'); c.beginPath(); c.moveTo(-1, -31); c.lineTo(-11 + Math.sin(pose.cape * 3) * 1.5, -28); c.lineTo(-1, -25); c.closePath(); c.fill();
      break;
    }
    case 'rapier': {
      P.fill(metal(-0.9, 0.9)); P.poly([-0.9, -1, 0, -34, 0.9, -1]); P.f();
      P.glowStroke(rgba('#ffffff', 0.8), 0.4, 2); c.beginPath(); c.moveTo(0, -3); c.lineTo(0, -30); c.stroke(); P.noGlow();
      P.stroke('#d8b25a', 1.3); c.beginPath(); c.arc(0, 0, 4, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
      P.fill(acc); P.rr(-4, -1.6, 8, 1.6, 0.6); P.f(); P.fill('#3a2a24'); P.rr(-1, 0, 2, 4.5, 0.8); P.f();
      break;
    }
    case 'scythe': {
      shaft(12, -34, '#2d2440', 2.8);
      P.glow(acc, 9); c.beginPath(); c.moveTo(0, -34); c.quadraticCurveTo(-23, -40, -27, -20); c.quadraticCurveTo(-17, -31, 0, -29); c.closePath(); c.fill(); P.noGlow();
      if (!P.em) { P.fill(rgba('#ffffff', 0.6)); c.beginPath(); c.moveTo(-2, -33); c.quadraticCurveTo(-18, -37, -24, -24); c.quadraticCurveTo(-17, -33, -2, -31.5); c.fill(); }
      P.fill('#5a4a7a'); P.rr(-2.5, -35, 5, 3.5, 1); P.f();
      break;
    }
    case 'daggers': case 'dagger2': {
      P.fill('#2b3a1e'); P.rr(-1.2, -1, 2.4, 5, 1); P.f();
      P.fill(acc); P.rr(-3, -2, 6, 1.6, 0.6); P.f();
      P.glow(acc, 5); P.poly([-1.6, -2, 0, w === 'daggers' ? -15 : -12, 1.6, -2]); P.f(); P.noGlow();
      break;
    }
    case 'bow': {
      c.rotate(-rot);
      P.stroke('#8b5a2b', 2.4); c.beginPath(); c.moveTo(1, -13); c.quadraticCurveTo(9, 0, 1, 13); c.stroke();
      P.stroke('#d8b47a', 1); c.beginPath(); c.moveTo(2.5, -9); c.quadraticCurveTo(7.5, 0, 2.5, 9); c.stroke();
      P.fill(acc); P.rr(2.5, -2, 3, 4, 1); P.f();
      break;
    }
    case 'gun': {
      c.rotate(Math.PI / 2 - rot + (rot - 1.5) * 0.3);
      P.fill('#5a3a20'); P.rr(-7, -1.5, 8, 5, 1.6); P.f();
      P.fill(P.lin(0, -3, 0, 3, [[0, '#8a8a96'], [1, '#3a3a44']])); P.rr(-1, -2.6, 20, 4.4, 1.4); P.f();
      P.fill('#2a2a30'); P.rr(16, -3.2, 4, 5.6, 1); P.f();
      P.fill(acc); P.rr(5, -3.6, 5, 1.6, 0.6); P.f(); P.rr(2, 1.4, 1.6, 3, 0.6); P.f();
      if (pose.flash > 0) { c.globalAlpha = pose.flash; P.glow('#fff3b0', 10); P.poly([20, -0.4, 28, -4, 26, -0.4, 31, 1, 26, 1.6, 27, 5]); P.f(); c.globalAlpha = 1; P.noGlow(); }
      break;
    }
    case 'staff_fire': case 'staff_ice': case 'staff_storm': case 'staff_hex': {
      shaft(14, -26, '#5b3f2a', 2.8);
      P.fill(shade(acc, -0.45)); P.rr(-2.4, -26, 4.8, 3, 1); P.f();
      if (w === 'staff_ice') { P.glow(acc, 8 + pose.glow * 8); P.poly([0, -40, 4, -31, 0, -26, -4, -31]); P.f(); P.poly([-3, -34, -7, -36, -4, -30]); P.f(); P.poly([3, -34, 7, -36, 4, -30]); P.f(); P.noGlow(); }
      else if (w === 'staff_fire') {
        P.stroke('#5b3f2a', 1.6); c.beginPath(); c.moveTo(-3, -26); c.quadraticCurveTo(-6, -32, -2, -36); c.moveTo(3, -26); c.quadraticCurveTo(6, -32, 2, -36); c.stroke();
        const f = Math.sin(pose.cape * 5) * 1.2;
        P.glow('#ff7a1e', 10 + pose.glow * 10); c.beginPath(); c.moveTo(0, -42 - f - pose.glow * 4); c.quadraticCurveTo(5, -34, 0, -28); c.quadraticCurveTo(-5, -34, 0, -42 - f - pose.glow * 4); c.fill();
        P.glow('#fff1b0', 5); P.ell(0, -32, 1.8, 3); P.f(); P.noGlow();
      } else if (w === 'staff_storm') {
        orb(-31, 4.6, acc);
        P.glowStroke('#ffffff', 0.7, 5); c.beginPath(); c.moveTo(-6, -36); c.lineTo(-3, -33); c.lineTo(-5, -30); c.moveTo(6, -27); c.lineTo(3, -30); c.lineTo(5, -33); c.stroke(); P.noGlow();
      } else {
        P.stroke('#3a2440', 1.4); c.beginPath(); c.arc(0, -31, 6, Math.PI * 0.8, Math.PI * 2.2); c.stroke();
        orb(-31, 4.2, acc);
      }
      break;
    }
    case 'mace': {
      shaft(5, -16, '#8a7a52', 2.6);
      P.fill('#d8c690'); P.rr(-2.2, -17, 4.4, 2, 0.8); P.f();
      P.glow(acc, 6 + pose.glow * 10); P.circ(0, -21, 4.8); P.f(); P.noGlow();
      P.fill(P.em ? '#000' : '#f6e7a0'); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; P.poly([Math.cos(a) * 4, -21 + Math.sin(a) * 4, Math.cos(a + 0.25) * 7, -21 + Math.sin(a + 0.25) * 7, Math.cos(a + 0.5) * 4, -21 + Math.sin(a + 0.5) * 4]); P.f(); }
      break;
    }
    case 'lute': {
      c.rotate(-rot + 0.9);
      P.fill(P.rad(-1, 2, 1, 10, [[0, '#e0a060'], [1, '#8a5428']])); P.ell(0, 3, 7.5, 9.5, 0.2); P.f();
      P.fill('#3a210f'); P.circ(0, 2, 2.3); P.f();
      P.fill('#6b3f1d'); P.rr(-1.4, -18, 2.8, 14, 1); P.f(); P.fill('#4a2a12'); P.rr(-2.4, -21, 4.8, 4, 1); P.f();
      P.stroke('rgba(255,240,200,0.8)', 0.35); c.beginPath(); c.moveTo(-0.6, -18); c.lineTo(-0.6, 8); c.moveTo(0.6, -18); c.lineTo(0.6, 8); c.stroke();
      if (pose.glow > 0.3) { P.glow(acc, 6); c.globalAlpha = pose.glow; c.font = '7px serif'; c.fillText('♪', 6, -6 - pose.glow * 6); c.fillText('♫', -10, -10 - pose.glow * 4); c.globalAlpha = 1; P.noGlow(); }
      break;
    }
    case 'totem': {
      shaft(14, -24, '#4b3b2a', 3.2);
      P.fill(P.lin(-5, 0, 5, 0, [[0, '#8a7a5a'], [1, '#4a3e2a']])); P.rr(-5, -33, 10, 10, 2); P.f();
      P.fill('#2a2218'); P.rr(-3, -30, 2, 2, 0.5); P.f(); P.rr(1, -30, 2, 2, 0.5); P.f();
      P.fill('#3a6a3a'); P.ell(-6, -24, 3, 1.4, 0.5); P.f(); P.ell(6, -25, 3, 1.4, -0.5); P.f();
      orb(-37, 3.2, acc);
      break;
    }
  }
  c.restore();
}

function drawHat(P: Painter, c: CanvasRenderingContext2D, hat: string, A: string, x: number, y: number, id: string, pose: Pose) {
  c.save(); c.translate(x, y); c.scale(1.25, 1.25);
  switch (hat) {
    case 'helm': {
      P.fill(P.lin(-11, -12, 11, 4, [[0, '#e6edf7'], [0.5, '#a9b8cc'], [1, '#56657c']]));
      c.beginPath(); c.arc(0, -1, 11, Math.PI, 0); c.lineTo(11, 4); c.lineTo(7, 4); c.lineTo(7, 1); c.lineTo(-11, 2); c.closePath(); c.fill();
      P.fill('#1c2330'); P.rr(1, -2.5, 10, 3, 1); P.f();
      P.fill('#7c8ca4'); P.rr(-11, 1, 18, 2, 1); P.f();
      P.fill(rgba('#ffffff', 0.5)); P.ell(-4, -8, 4, 1.6, -0.4); P.f();
      P.fill(A); P.rr(-1.2, -14, 2.4, 8, 1); P.f();
      P.fill('#c0303e'); c.beginPath(); c.moveTo(0, -13); c.quadraticCurveTo(-10, -16, -15, -8 + Math.sin(pose.cape * 2)); c.quadraticCurveTo(-8, -11, 0, -10); c.fill();
      break;
    }
    case 'rock': {
      P.glow(A, 8); P.poly([-4, -9, 0, -18, 4, -9]); P.f(); P.poly([4, -8, 9, -15, 9, -6]); P.f(); P.poly([-9, -5, -10, -12, -5, -7]); P.f(); P.noGlow();
      break;
    }
    case 'horns': {
      P.fill(P.lin(-11, -10, 11, 0, [[0, '#7a5a3a'], [1, '#4a3020']])); c.beginPath(); c.arc(0, -3, 10.5, Math.PI * 1.02, -0.02); c.lineTo(10, -1); c.lineTo(-10, -1); c.closePath(); c.fill();
      P.fill('#a8a8b8'); P.rr(-10.5, -3, 21, 2.4, 1); P.f();
      [-1, 1].forEach((s) => {
        P.fill(P.lin(s * 6, -6, s * 15, -20, [[0, '#efe3c8'], [1, '#b8a582']]));
        c.beginPath(); c.moveTo(s * 7, -6); c.quadraticCurveTo(s * 17, -10, s * 15, -21); c.quadraticCurveTo(s * 12, -11, s * 4, -8.5); c.closePath(); c.fill();
        P.stroke('#7a6a4f', 0.5); c.beginPath(); c.moveTo(s * 10, -8.5); c.lineTo(s * 11, -7); c.moveTo(s * 13, -11); c.lineTo(s * 14, -10); c.stroke();
      });
      break;
    }
    case 'plume': {
      P.fill(P.lin(-10, -10, 10, 2, [[0, '#f0f4f8'], [1, '#7a8a9a']])); c.beginPath(); c.arc(0, -2, 10.8, Math.PI, 0); c.lineTo(10.8, 0); c.lineTo(-10.8, 0); c.closePath(); c.fill();
      P.fill('#c9a24a'); P.rr(-10.8, -1.5, 21.6, 2, 0.8); P.f(); P.rr(-1, -12, 2, 11, 0.8); P.f();
      P.fill(A); c.beginPath(); c.moveTo(0, -12); c.quadraticCurveTo(-14, -24, -18, -8 + Math.sin(pose.cape * 2) * 1.5); c.quadraticCurveTo(-9, -14, 0, -10); c.fill();
      P.fill(shade(A, -0.3)); c.beginPath(); c.moveTo(0, -11); c.quadraticCurveTo(-10, -18, -14, -9); c.quadraticCurveTo(-8, -12, 0, -10); c.fill();
      break;
    }
    case 'tricorn': {
      P.fill('#26202a'); c.beginPath(); c.moveTo(-16, -4); c.lineTo(-2, -18); c.lineTo(15, -5); c.quadraticCurveTo(0, -9, -16, -4); c.fill();
      P.fill('#3a3040'); c.beginPath(); c.moveTo(-9, -8); c.lineTo(-2, -16); c.lineTo(8, -8); c.fill();
      P.fill('#d8b25a'); c.beginPath(); c.moveTo(-16, -4); c.quadraticCurveTo(0, -9, 15, -5); c.lineTo(15, -6.3); c.quadraticCurveTo(0, -10.3, -16, -5.3); c.fill();
      P.fill(A); c.beginPath(); c.moveTo(-3, -15); c.quadraticCurveTo(-14, -24, -19, -16); c.quadraticCurveTo(-10, -18, -3, -13); c.fill();
      break;
    }
    case 'hood': break; // drawn in head for the wraith
    case 'mask': {
      P.fill(P.lin(-10, 2, 10, 9, [[0, shade(A, 0.1)], [1, shade(A, -0.4)]])); c.beginPath(); c.moveTo(-9, 2.5); c.lineTo(10, 2.5); c.lineTo(8, 9); c.lineTo(-5, 8.5); c.closePath(); c.fill();
      P.stroke(shade(A, -0.55), 0.5); c.beginPath(); c.moveTo(3, 4); c.lineTo(3, 8); c.moveTo(6, 4); c.lineTo(6, 8); c.stroke();
      P.fill('#2b4a1d'); P.rr(-11, -6, 3, 9, 1.4); P.f();
      P.fill(A); c.beginPath(); c.moveTo(-10, -4); c.quadraticCurveTo(-18, -2 + pose.stride, -20, 4); c.lineTo(-17, 3); c.quadraticCurveTo(-15, -1, -10, -2); c.fill();
      break;
    }
    case 'feather': {
      P.fill(P.lin(-12, -12, 12, -4, [[0, '#4f7a3a'], [1, '#2a4a1e']])); c.beginPath(); c.moveTo(-13, -4); c.quadraticCurveTo(-6, -15, 4, -13); c.quadraticCurveTo(12, -11, 14, -3); c.quadraticCurveTo(0, -7, -13, -4); c.fill();
      P.fill('#3a2a1a'); c.beginPath(); c.moveTo(-12, -4.5); c.quadraticCurveTo(0, -7.5, 13.5, -3.5); c.lineTo(13, -5); c.quadraticCurveTo(0, -9, -12, -6); c.fill();
      P.fill('#c94f3a'); P.ell(-9, -13, 2.6, 9, -0.7); P.f(); P.stroke('#7a2a1a', 0.4); c.beginPath(); c.moveTo(-4, -8); c.lineTo(-14, -19); c.stroke();
      break;
    }
    case 'goggles': {
      P.stroke('#4a3020', 2.2); c.beginPath(); c.arc(0, -2, 10.4, Math.PI * 1.05, -0.1); c.stroke();
      [-1, 6].forEach((o) => { P.fill('#6a5a4a'); P.circ(o, -8, 4.2); P.f(); P.glow(A, 3); P.circ(o, -8, 3); P.f(); P.noGlow(); if (!P.em) { P.fill(rgba('#ffffff', 0.7)); P.circ(o - 1, -9, 1); P.f(); } });
      break;
    }
    case 'wizard': {
      const g = P.lin(-14, -30, 14, -4, [[0, '#8a2a1e'], [1, '#3a0e08']]);
      P.fill(g); c.beginPath(); c.moveTo(-15, -3); c.quadraticCurveTo(0, -7, 15, -3); c.quadraticCurveTo(0, 1, -15, -3); c.fill();
      c.beginPath(); c.moveTo(-10, -5); c.lineTo(10, -5); c.quadraticCurveTo(2, -16, -4, -30); c.quadraticCurveTo(-2, -18, -10, -5); c.closePath(); c.fill();
      P.fill(A); P.rr(-10, -8, 20, 3, 1); P.f();
      P.fill(rgba('#ffd27a', 0.8)); [[-4, -14], [2, -10], [-1, -20]].forEach(([sx, sy]) => { P.poly([sx, sy - 1.2, sx + 0.4, sy, sx, sy + 1.2, sx - 0.4, sy]); P.f(); });
      P.glow(A, 8); P.circ(-4, -30, 2.4); P.f(); P.noGlow();
      break;
    }
    case 'crown_ice': {
      for (let i = -2; i <= 2; i++) { P.glow(A, 8); P.poly([i * 5 - 3, -7, i * 5, -16 - (2 - Math.abs(i)) * 4, i * 5 + 3, -7]); P.f(); }
      P.noGlow(); P.fill('#a8d8f0'); P.rr(-12, -8.5, 24, 2.6, 1.2); P.f();
      P.glow('#ffffff', 4); P.circ(0, -7.2, 1.3); P.f(); P.noGlow();
      break;
    }
    case 'spikes': {
      P.fill(P.lin(-10, -18, 10, -5, [[0, '#ffffff'], [1, '#bcc8e8']]));
      for (let i = -2; i <= 2; i++) { P.poly([i * 5 - 4, -5, i * 6 - 3, -19 - (i % 2 ? 0 : 3), i * 5 + 4, -5]); P.f(); }
      c.beginPath(); c.arc(0, -2, 10.6, Math.PI, 0); c.fill();
      P.glowStroke(A, 0.8, 6); c.beginPath(); c.moveTo(-8, -14); c.lineTo(-5, -10); c.lineTo(-7, -7); c.stroke(); P.noGlow();
      break;
    }
    case 'witch': {
      P.fill('#25122a'); P.ell(0, -6, 18, 4.2); P.f();
      P.fill(P.lin(-9, -26, 9, -7, [[0, '#4a2452'], [1, '#1a0a1e']])); c.beginPath(); c.moveTo(-9, -7); c.lineTo(9, -7); c.quadraticCurveTo(3, -18, -12, -27); c.quadraticCurveTo(-4, -18, -9, -7); c.fill();
      P.fill(A); P.rr(-8.5, -10.5, 17, 2.6, 1); P.f();
      P.glow(A, 5); P.poly([3, -10.5, 4.5, -8.6, 3, -7.4, 1.5, -8.6]); P.f(); P.noGlow();
      break;
    }
    case 'halo': {
      P.fill(P.lin(-11, -10, 11, 6, [[0, '#f6efd8'], [1, '#c9b78a']])); c.beginPath(); c.arc(0, -2.5, 11.2, Math.PI * 0.95, Math.PI * 0.05 + Math.PI * 2); c.lineTo(11, 6); c.quadraticCurveTo(10, -1, 7, -4); c.quadraticCurveTo(-2, -8, -9, -3); c.lineTo(-11, 7); c.closePath(); c.fill();
      P.fill(A); P.rr(-11, -1.5, 3, 7, 1); P.f();
      P.glowStroke(A, 2, 10); c.beginPath(); c.ellipse(0, -17 - Math.sin(pose.cape * 2) * 0.8, 9, 3, 0, 0, Math.PI * 2); c.stroke(); P.noGlow();
      break;
    }
    case 'beret': {
      P.fill(P.rad(-2, -10, 1, 13, [[0, '#8a3052'], [1, '#4a1430']])); P.ell(-2, -8, 12.5, 5.2, -0.2); P.f();
      P.fill('#3a1024'); P.circ(-2, -12.6, 1.4); P.f();
      P.fill(A); P.ell(-12, -12, 2, 7.5, 0.8); P.f(); P.stroke(shade(A, -0.4), 0.4); c.beginPath(); c.moveTo(-7, -8); c.lineTo(-17, -16); c.stroke();
      break;
    }
    case 'antlers': {
      P.stroke('#d8c8a2', 2.2); [-1, 1].forEach((s) => { c.beginPath(); c.moveTo(s * 5, -8); c.lineTo(s * 11, -20); c.moveTo(s * 8, -14); c.lineTo(s * 15, -15); c.moveTo(s * 10, -18); c.lineTo(s * 7, -24); c.stroke(); });
      P.fill('#3f6a33'); P.ell(-6, -9, 4, 1.8, 0.4); P.f(); P.ell(5, -10, 3.4, 1.6, -0.5); P.f();
      P.glow(A, 4); P.circ(0, -9, 1.2); P.f(); P.noGlow();
      break;
    }
  }
  c.restore();
}

// ================= animation keyframes =================
export type AnimName = 'idle' | 'walk' | 'attack' | 'cast' | 'hurt';
export const ANIM_FRAMES: Record<AnimName, number> = { idle: 4, walk: 6, attack: 5, cast: 5, hurt: 1 };
export const ANIM_START: Record<AnimName, number> = { idle: 0, walk: 4, attack: 10, cast: 15, hurt: 20 };
export const TOTAL_FRAMES = 21;

const K = (arr: number[], i: number) => arr[Math.min(arr.length - 1, i)];
function attackKeys(w: string) {
  switch (w) {
    case 'axe': case 'mace': case 'scythe':
      return { armF: [-0.9, 0.7, 1.8, 2.0, 0.9], elbF: [0.9, 0.3, 0.1, 0.2, 0.4], wRot: [-1.4, 0.4, 2.0, 2.5, 1.1], lean: [-0.12, 0.08, 0.22, 0.16, 0.05], smear: [0, 1, 0.9, 0.3, 0], dx: [-1, 1, 3, 2.5, 1], squash: [1.03, 1, 0.95, 0.97, 1] };
    case 'lance': case 'rapier':
      return { armF: [0.1, 1.3, 1.6, 1.55, 0.9], elbF: [1.2, 0.4, 0.05, 0.1, 0.5], wRot: [0.9, 1.45, 1.6, 1.6, 1.1], lean: [-0.14, 0.1, 0.24, 0.18, 0.05], smear: [0, 0, 0, 0, 0], dx: [-3, 2, 6, 5, 1.5], squash: [1.02, 1, 0.96, 0.98, 1] };
    case 'fist': case 'shield':
      return { armF: [-0.5, 1.2, 1.65, 1.4, 0.6], elbF: [1.3, 0.6, 0.1, 0.2, 0.6], wRot: [0.2, 1.2, 1.6, 1.4, 0.5], lean: [-0.12, 0.12, 0.24, 0.16, 0.05], smear: [0, 0.6, 1, 0.3, 0], dx: [-2, 2, 6, 4, 1], squash: [1.04, 1, 0.94, 0.97, 1] };
    case 'daggers':
      return { armF: [-0.4, 1.5, 0.6, 1.6, 0.6], armB: [0.8, -0.2, 1.5, 0.4, 0], elbF: [1.2, 0.1, 0.9, 0.1, 0.5], wRot: [0.4, 1.7, 1.0, 1.7, 0.6], lean: [-0.08, 0.18, 0.1, 0.2, 0.04], smear: [0, 0.8, 0.4, 0.8, 0], dx: [-1, 4, 3, 5, 1], squash: [1, 0.97, 1, 0.97, 1] };
    case 'bow':
      return { armB: [1.45, 1.5, 1.52, 1.5, 1.3], elbB: [0.1, 0.05, 0.05, 0.05, 0.2], armF: [1.2, 1.1, 1.0, 1.3, 0.8], elbF: [1.2, 1.8, 2.2, 0.6, 0.6], draw: [0.3, 0.75, 1, 0, 0], flash: [0, 0, 0, 1, 0.3], wRot: [0, 0, 0, 0, 0], lean: [0, -0.04, -0.06, 0.04, 0], dx: [0, 0, -0.5, -1.5, -0.5], squash: [1, 1, 1, 1, 1] };
    case 'gun':
      return { armF: [1.2, 1.5, 1.55, 1.45, 1.2], elbF: [0.4, 0.05, 0.05, 0.2, 0.3], armB: [0.9, 1.3, 1.3, 1.2, 0.7], wRot: [1.2, 1.5, 1.25, 1.4, 1.3], flash: [0, 0, 1, 0.2, 0], lean: [0, 0.02, -0.12, -0.05, 0], dx: [0, 0, -2.5, -1.5, -0.5], squash: [1, 1, 1.02, 1, 1] };
    case 'lute':
      return { armF: [0.7, 0.9, 1.0, 0.8, 0.6], armB: [0.6, 1.1, 0.5, 1.1, 0.4], wRot: [0.9, 1.0, 1.1, 1.0, 0.9], glow: [0.3, 0.6, 1, 0.7, 0.3], lean: [0, 0.05, 0.08, 0.04, 0], dx: [0, 0, 0, 0, 0], squash: [1, 0.98, 1, 0.98, 1] };
    default: // staffs, totem
      return { armF: [0.2, 0.9, 1.5, 1.35, 0.6], elbF: [1, 0.5, 0.15, 0.2, 0.5], wRot: [-0.1, 0.6, 1.25, 1.1, 0.45], glow: [0.3, 0.7, 1, 0.7, 0.35], lean: [-0.06, 0.06, 0.16, 0.1, 0.02], smear: [0, 0, 0, 0, 0], dx: [-1, 1, 3, 2, 0.5], squash: [1.02, 1, 0.96, 0.98, 1] };
  }
}
export function poseFor(id: string, anim: AnimName, i: number): Pose {
  const w = CH[id].look.weapon;
  const p: Pose = { ...BASE_POSE };
  if (w === 'bow') { p.armB = 1.35; p.elbB = 0.15; p.armF = 0.7; p.elbF = 1.4; }
  if (w === 'gun') { p.armF = 0.9; p.elbF = 0.7; p.wRot = 1.1; }
  if (w === 'shield') { p.armF = 0.9; p.elbF = 0.7; }
  if (w.startsWith('staff') || w === 'totem') { p.armF = 0.55; p.elbF = 0.35; p.wRot = 0.05; }
  if (w === 'lute') { p.armF = 0.7; p.armB = 0.6; p.elbB = 1.2; p.wRot = 0.9; }
  if (w === 'lance' || w === 'scythe') { p.wRot = 0.15; }
  if (w === 'fist') { p.armF = 0.4; p.elbF = 0.9; p.armB = 0.2; }
  const ph = (i / ANIM_FRAMES[anim]) * Math.PI * 2;
  p.cape = ph;
  switch (anim) {
    case 'idle':
      p.bob = [0, 0.6, 1.0, 0.6][i]; p.armF += Math.sin(ph) * 0.06; p.armB += Math.sin(ph + 1) * 0.06; p.wRot += Math.sin(ph) * 0.05; p.glow = 0.3 + Math.sin(ph) * 0.1;
      p.squash = 1 + Math.sin(ph) * 0.012; p.blink = i === 3;
      break;
    case 'walk':
      p.stride = Math.sin(ph); p.lift = Math.max(0, Math.cos(ph)); p.bob = Math.abs(Math.sin(ph)) * 2; p.lean = 0.07;
      if (w !== 'bow' && w !== 'gun' && w !== 'lute') { p.armF += -Math.sin(ph) * 0.35; p.armB += Math.sin(ph) * 0.45; }
      p.wRot += -Math.sin(ph) * 0.12;
      break;
    case 'attack': {
      const k = attackKeys(w);
      for (const key of Object.keys(k)) (p as any)[key] = K(k[key], i);
      p.cape = ph * 0.5;
      break;
    }
    case 'cast': {
      const up = [0.5, 1.6, 2.3, 2.35, 1.0][i];
      p.armF = up; p.elbF = [0.6, 0.3, 0.1, 0.1, 0.4][i]; p.armB = [0.2, 1.3, 2.2, 2.3, 0.7][i]; p.elbB = 0.2;
      p.wRot = [0.3, 0.15, 0.05, 0.05, 0.25][i] + (w === 'gun' ? 1 : 0);
      p.glow = [0.3, 0.65, 1, 0.85, 0.4][i]; p.circle = [0, 0.5, 1, 1, 0.45][i]; p.bob = [0, 1, 2.6, 2.2, 0.6][i];
      p.lean = [0.02, -0.06, -0.1, -0.08, 0][i]; p.squash = [0.96, 1.02, 1.04, 1.02, 1][i];
      if (w === 'bow') { p.armB = up; p.armF = up - 0.2; p.draw = 0.6; }
      break;
    }
    case 'hurt':
      p.lean = -0.28; p.armF = -0.2; p.armB = -0.5; p.dx = -2; p.squash = 0.95; p.hurt = 1; p.wRot -= 0.4;
      break;
  }
  return p;
}

// ================= frame rendering =================
export const FRAME = { W: 136, H: 120, OX: 68, OY: 108 }; // art units; origin = feet
const OUTLINE = '#0f0b1a';
function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; }
let scratchA: HTMLCanvasElement, scratchB: HTMLCanvasElement;

/** Draw one outlined frame into dst at (dx,dy) (pixels). */
export function renderFrameInto(dst: CanvasRenderingContext2D, dx: number, dy: number, id: string, pose: Pose, res: number, team: string, emissive: boolean) {
  const w = FRAME.W * res, h = FRAME.H * res;
  if (!scratchA || scratchA.width !== w || scratchA.height !== h) { scratchA = canvas(w, h); scratchB = canvas(w, h); }
  const a = scratchA.getContext('2d');
  a.setTransform(1, 0, 0, 1, 0, 0); a.clearRect(0, 0, w, h);
  a.setTransform(res, 0, 0, res, FRAME.OX * res, FRAME.OY * res);
  drawChampion(a, id, pose, { em: emissive, res, team });
  a.setTransform(1, 0, 0, 1, 0, 0);
  if (emissive) { dst.drawImage(scratchA, dx, dy); return; }
  // silhouette outline: tint a copy and stamp it in 8 directions behind the art
  const b = scratchB.getContext('2d');
  b.globalCompositeOperation = 'source-over'; b.clearRect(0, 0, w, h); b.drawImage(scratchA, 0, 0);
  b.globalCompositeOperation = 'source-in'; b.fillStyle = OUTLINE; b.fillRect(0, 0, w, h); b.globalCompositeOperation = 'source-over';
  const r = 1.15 * res;
  for (let k = 0; k < 8; k++) { const ang = (k / 8) * Math.PI * 2; dst.drawImage(scratchB, dx + Math.cos(ang) * r, dy + Math.sin(ang) * r); }
  dst.drawImage(scratchA, dx, dy);
  // soft top-left key light / bottom-right shade for volume
  dst.save(); dst.globalCompositeOperation = 'source-atop';
  const g = dst.createLinearGradient(dx, dy, dx + w, dy + h);
  g.addColorStop(0, 'rgba(255,240,220,0.10)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(10,0,40,0.18)');
  dst.fillStyle = g; dst.fillRect(dx, dy, w, h); dst.restore();
}

/** Square portrait (bust) with a lit backdrop; returned as a canvas. */
export function renderPortrait(id: string, size = 128): HTMLCanvasElement {
  const cv = canvas(size, size), x = cv.getContext('2d');
  const ch = CH[id];
  const bg = x.createRadialGradient(size * 0.5, size * 0.42, size * 0.05, size * 0.5, size * 0.5, size * 0.75);
  bg.addColorStop(0, shade(ch.look.acc, -0.35)); bg.addColorStop(0.55, shade(ch.look.body, -0.62)); bg.addColorStop(1, '#070912');
  x.fillStyle = bg; x.fillRect(0, 0, size, size);
  // light rays
  x.save(); x.globalAlpha = 0.12; x.fillStyle = ch.look.acc;
  for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(size / 2, size * 0.35); const a = -Math.PI / 2 + (i - 2.5) * 0.42; x.lineTo(size / 2 + Math.cos(a - 0.08) * size, size * 0.35 + Math.sin(a - 0.08) * size); x.lineTo(size / 2 + Math.cos(a + 0.08) * size, size * 0.35 + Math.sin(a + 0.08) * size); x.fill(); }
  x.restore();
  const res = size / 52; // art units visible across the portrait
  const tmp = canvas(FRAME.W * res, FRAME.H * res), t = tmp.getContext('2d');
  const pose = poseFor(id, 'idle', 1);
  renderFrameInto(t, 0, 0, id, pose, res, '#5a648c', false);
  t.globalCompositeOperation = 'lighter'; renderFrameInto(t, 0, 0, id, pose, res, '#5a648c', true);
  const headY = (FRAME.OY + HEAD_Y + 12) * res; // focus on the head/shoulders
  x.drawImage(tmp, size / 2 - FRAME.OX * res - 2 * res, size * 0.47 - headY);
  // vignette + frame shine
  const vg = x.createRadialGradient(size / 2, size / 2, size * 0.35, size / 2, size / 2, size * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)'); x.fillStyle = vg; x.fillRect(0, 0, size, size);
  return cv;
}
