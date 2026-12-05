// Paints the arena floor once per battle: flagstones with grime and cracks, team
// base platforms in each team's colour, the Crown dais and the stone rim.
import { ARENA } from '../battle/engine.ts';
import { rgba, shade } from '../core/util.ts';

function seeded(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export function paintArena(colors: [string, string], scale = 2): HTMLCanvasElement {
  const W = ARENA.W, H = ARENA.H;
  const c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale;
  const x = c.getContext('2d'); x.scale(scale, scale);
  const R = seeded(1337);
  // abyss behind the rim
  const ab = x.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, 700); ab.addColorStop(0, '#1b2140'); ab.addColorStop(1, '#05060d');
  x.fillStyle = ab; x.fillRect(0, 0, W, H);
  x.save(); x.beginPath(); x.roundRect(14, 16, W - 28, H - 30, 60); x.clip();
  // floor base
  const fl = x.createLinearGradient(0, 0, 0, H); fl.addColorStop(0, '#565d7c'); fl.addColorStop(1, '#3b4058');
  x.fillStyle = fl; x.fillRect(0, 0, W, H);
  // flagstone slabs on a grid; some cells merge into larger slabs
  const cell = 36, cols = Math.ceil(W / cell) + 1, rows = Math.ceil(H / cell) + 1;
  const used = new Set<number>();
  for (let gy = 0; gy < rows; gy++) for (let gx = 0; gx < cols; gx++) {
    if (used.has(gy * 1000 + gx)) continue;
    let w = 1, h = 1; const r = R();
    if (r < 0.18 && !used.has(gy * 1000 + gx + 1)) w = 2; else if (r < 0.3) h = 2;
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) used.add((gy + yy) * 1000 + gx + xx);
    const sx = gx * cell, sy = gy * cell, sw = w * cell, sh = h * cell;
    const tone = 0.84 + R() * 0.24, warm = R() < 0.18 ? 10 : 0;
    const g = x.createLinearGradient(sx, sy, sx + sw, sy + sh);
    g.addColorStop(0, `rgb(${(96 + warm) * tone | 0},${100 * tone | 0},${(124 - warm) * tone | 0})`);
    g.addColorStop(1, `rgb(${(78 + warm) * tone | 0},${82 * tone | 0},${(104 - warm) * tone | 0})`);
    x.fillStyle = g; x.beginPath(); x.roundRect(sx + 1.5, sy + 1.5, sw - 3, sh - 3, 4); x.fill();
    x.strokeStyle = 'rgba(255,255,255,.08)'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(sx + 3, sy + sh - 3); x.lineTo(sx + 3, sy + 3); x.lineTo(sx + sw - 3, sy + 3); x.stroke();
    x.strokeStyle = 'rgba(0,0,0,.3)'; x.beginPath(); x.moveTo(sx + sw - 2.5, sy + 4); x.lineTo(sx + sw - 2.5, sy + sh - 2.5); x.lineTo(sx + 4, sy + sh - 2.5); x.stroke();
    // speckle
    for (let k = 0; k < 4; k++) { x.fillStyle = R() < 0.5 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.06)'; x.beginPath(); x.arc(sx + 4 + R() * (sw - 8), sy + 4 + R() * (sh - 8), 0.6 + R() * 1.4, 0, 7); x.fill(); }
    if (R() < 0.1) { x.strokeStyle = 'rgba(12,14,28,.5)'; x.lineWidth = 1.1; x.beginPath(); let cx = sx + 4 + R() * (sw - 8), cy = sy + 3; x.moveTo(cx, cy); for (let k = 0; k < 4; k++) { cx += (R() - 0.5) * 10; cy += sh / 4.5; x.lineTo(cx, cy); } x.stroke(); }
  }
  // grime / noise blotches
  for (let i = 0; i < 260; i++) {
    const px = R() * W, py = R() * H, r = 6 + R() * 40;
    const g = x.createRadialGradient(px, py, 0, px, py, r); const dark = R() < 0.7;
    g.addColorStop(0, dark ? 'rgba(10,10,24,.16)' : 'rgba(255,255,255,.05)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2);
  }
  // worn central lane
  const lane = x.createLinearGradient(0, H / 2 - 120, 0, H / 2 + 120); lane.addColorStop(0, 'rgba(0,0,0,0)'); lane.addColorStop(0.5, 'rgba(255,240,220,.06)'); lane.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = lane; x.fillRect(0, 0, W, H);
  // moss along edges
  for (let i = 0; i < 70; i++) { const side = R() < 0.5, px = R() * W, py = side ? 20 + R() * 30 : H - 20 - R() * 30; x.fillStyle = `rgba(${70 + R() * 30 | 0},${110 + R() * 30 | 0},${60},${0.15 + R() * 0.2})`; x.beginPath(); x.ellipse(px, py, 6 + R() * 14, 3 + R() * 5, R() * 3, 0, 7); x.fill(); }
  // carved lane lines
  x.strokeStyle = 'rgba(160,190,255,.12)'; x.lineWidth = 2; x.setLineDash([14, 10]); x.beginPath(); x.moveTo(W / 2, 24); x.lineTo(W / 2, H - 24); x.stroke(); x.setLineDash([]);
  // team bases
  [0, 1].forEach((ti) => {
    const b = ARENA.bases[ti], col = colors[ti];
    const gz = x.createRadialGradient(b.x, b.y, 10, b.x, b.y, 230); gz.addColorStop(0, rgba(col, 0.32)); gz.addColorStop(1, rgba(col, 0));
    x.fillStyle = gz; x.fillRect(0, 0, W, H);
    // raised platform
    x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.arc(b.x + 3, b.y + 5, 92, 0, 7); x.fill();
    const pg = x.createRadialGradient(b.x - 20, b.y - 25, 10, b.x, b.y, 92); pg.addColorStop(0, '#6a7298'); pg.addColorStop(1, '#30354e');
    x.fillStyle = pg; x.beginPath(); x.arc(b.x, b.y, 90, 0, 7); x.fill();
    x.strokeStyle = shade(col, -0.2); x.lineWidth = 4; x.beginPath(); x.arc(b.x, b.y, 88, 0, 7); x.stroke();
    x.strokeStyle = rgba(col, 0.9); x.lineWidth = 2; x.setLineDash([10, 8]); x.beginPath(); x.arc(b.x, b.y, 80, 0, 7); x.stroke(); x.setLineDash([]);
    x.save(); x.translate(b.x, b.y); x.strokeStyle = rgba(col, 0.85); x.lineWidth = 2.2;
    for (let i = 0; i < 6; i++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(32, 0); x.lineTo(56, 0); x.stroke(); x.beginPath(); x.arc(62, 0, 3, 0, 7); x.stroke(); }
    x.beginPath(); x.arc(0, 0, 28, 0, 7); x.stroke();
    x.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; x.lineTo(Math.cos(a) * 20, Math.sin(a) * 20); } x.closePath(); x.stroke();
    x.restore();
  });
  // crown dais
  const cx = ARENA.crown.x, cy = ARENA.crown.y;
  x.fillStyle = 'rgba(0,0,0,.4)'; x.beginPath(); x.arc(cx + 3, cy + 5, 74, 0, 7); x.fill();
  const dg = x.createRadialGradient(cx - 18, cy - 22, 6, cx, cy, 74); dg.addColorStop(0, '#3a3f5a'); dg.addColorStop(1, '#171a2a');
  x.fillStyle = dg; x.beginPath(); x.arc(cx, cy, 72, 0, 7); x.fill();
  x.strokeStyle = '#c9a24a'; x.lineWidth = 4; x.beginPath(); x.arc(cx, cy, 71, 0, 7); x.stroke();
  x.strokeStyle = 'rgba(255,215,130,.4)'; x.lineWidth = 1.5; x.beginPath(); x.arc(cx, cy, 58, 0, 7); x.stroke(); x.beginPath(); x.arc(cx, cy, 30, 0, 7); x.stroke();
  x.save(); x.translate(cx, cy); x.fillStyle = 'rgba(255,215,130,.55)';
  // carved rune glyphs drawn as strokes (no font dependency)
  x.strokeStyle = 'rgba(255,215,130,.55)'; x.lineWidth = 1.4;
  for (let i = 0; i < 12; i++) {
    x.rotate(Math.PI / 6); x.beginPath(); const k = i % 4;
    x.moveTo(-3, -60); x.lineTo(-3, -68);
    if (k === 0) { x.moveTo(-3, -66); x.lineTo(3, -63); } else if (k === 1) { x.moveTo(-3, -68); x.lineTo(3, -64); x.lineTo(-3, -61); } else if (k === 2) { x.moveTo(3, -60); x.lineTo(3, -68); x.moveTo(-3, -64); x.lineTo(3, -64); } else { x.moveTo(-3, -68); x.lineTo(3, -60); }
    x.stroke();
  }
  x.restore();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; x.fillStyle = '#c9a24a'; x.beginPath(); x.arc(cx + Math.cos(a) * 44, cy + Math.sin(a) * 44, 2.5, 0, 7); x.fill(); }
  // scorch marks
  for (let i = 0; i < 5; i++) { const px = 250 + R() * 500, py = 80 + R() * 400, r = 18 + R() * 22; const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(10,6,4,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2); }
  // vignette
  const vg = x.createRadialGradient(W / 2, H / 2, 260, W / 2, H / 2, 640); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)');
  x.fillStyle = vg; x.fillRect(0, 0, W, H);
  x.restore();
  // stone rim with gold inlay
  x.strokeStyle = '#2a2f46'; x.lineWidth = 12; x.beginPath(); x.roundRect(14, 16, W - 28, H - 30, 60); x.stroke();
  x.strokeStyle = '#6a7298'; x.lineWidth = 4; x.beginPath(); x.roundRect(14, 16, W - 28, H - 30, 60); x.stroke();
  x.strokeStyle = 'rgba(255,215,130,.35)'; x.lineWidth = 1.5; x.beginPath(); x.roundRect(21, 23, W - 42, H - 44, 54); x.stroke();
  return c;
}
