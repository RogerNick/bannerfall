// Code-generated textures for particles, lights and arena props.
import { Texture } from 'pixi.js';
import { shade } from '../core/util.ts';

function cv(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): Texture {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'));
  return Texture.from(c);
}
let T: Record<string, Texture> = null;

export function tex(): Record<string, Texture> {
  if (T) return T;
  T = {};
  T.light = cv(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.65)'); g.addColorStop(0.6, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  });
  T.dot = cv(32, 32, (x) => {
    const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  });
  T.spark = cv(64, 16, (x) => {
    const g = x.createLinearGradient(0, 0, 64, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,1)');
    x.fillStyle = g; x.beginPath(); x.ellipse(32, 8, 32, 4, 0, 0, Math.PI * 2); x.fill();
  });
  T.star = cv(48, 48, (x) => {
    x.translate(24, 24); x.fillStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 8;
    x.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 4 : 20, a = (i * Math.PI) / 4; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.closePath(); x.fill();
  });
  T.plus = cv(32, 32, (x) => { x.fillStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 5; x.fillRect(12, 4, 8, 24); x.fillRect(4, 12, 24, 8); });
  T.smoke = cv(64, 64, (x) => {
    for (let i = 0; i < 7; i++) {
      const px = 20 + Math.random() * 24, py = 20 + Math.random() * 24, r = 12 + Math.random() * 10;
      const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    }
  });
  T.shadow = cv(64, 32, (x) => {
    const g = x.createRadialGradient(32, 16, 0, 32, 16, 30); g.addColorStop(0, 'rgba(0,0,0,0.6)'); g.addColorStop(0.6, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.setTransform(1, 0, 0, 0.5, 0, 8); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  });
  T.flame = cv(32, 48, (x) => {
    const g = x.createRadialGradient(16, 34, 1, 16, 30, 18); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.moveTo(16, 2); x.quadraticCurveTo(30, 28, 16, 46); x.quadraticCurveTo(2, 28, 16, 2); x.fill();
  });
  T.snow = cv(16, 16, (x) => { x.strokeStyle = '#fff'; x.lineWidth = 1.6; x.translate(8, 8); for (let i = 0; i < 3; i++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(-6, 0); x.lineTo(6, 0); x.stroke(); } });
  T.note = cv(24, 32, (x) => { x.fillStyle = '#fff'; x.beginPath(); x.ellipse(8, 25, 6, 4.5, -0.4, 0, Math.PI * 2); x.fill(); x.fillRect(12, 4, 2.5, 21); x.beginPath(); x.moveTo(14, 4); x.quadraticCurveTo(22, 8, 20, 16); x.quadraticCurveTo(18, 10, 14, 10); x.fill(); });
  T.skull = cv(40, 40, (x) => {
    x.fillStyle = '#fff'; x.beginPath(); x.arc(20, 17, 13, 0, Math.PI * 2); x.fill(); x.fillRect(12, 24, 16, 10);
    x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.ellipse(14.5, 18, 4, 4.5, 0, 0, Math.PI * 2); x.ellipse(25.5, 18, 4, 4.5, 0, 0, Math.PI * 2); x.fill();
    x.fillRect(16, 30, 2, 4); x.fillRect(22, 30, 2, 4); x.beginPath(); x.moveTo(20, 22); x.lineTo(18, 26); x.lineTo(22, 26); x.fill();
  });
  T.crown = cv(96, 72, (x) => {
    x.translate(48, 40); x.scale(2.6, 2.6);
    const g = x.createLinearGradient(0, -12, 0, 8); g.addColorStop(0, '#fff3c0'); g.addColorStop(0.5, '#ffd76a'); g.addColorStop(1, '#c8902a');
    x.shadowColor = '#ffd76a'; x.shadowBlur = 10; x.fillStyle = g;
    x.beginPath(); x.moveTo(-14, 6); x.lineTo(-16, -8); x.lineTo(-7, -1); x.lineTo(0, -12); x.lineTo(7, -1); x.lineTo(16, -8); x.lineTo(14, 6); x.closePath(); x.fill();
    x.shadowBlur = 0; x.fillStyle = '#9a6a20'; x.fillRect(-14, 4, 28, 4);
    x.fillStyle = '#ff4f7a'; x.beginPath(); x.arc(0, -3, 2.5, 0, 7); x.fill();
    x.fillStyle = '#4fc8ff'; x.beginPath(); x.arc(-8, 5.8, 1.4, 0, 7); x.arc(8, 5.8, 1.4, 0, 7); x.fill();
    [[-16, -8], [0, -12], [16, -8]].forEach(([a, b]) => { x.fillStyle = '#fff6d8'; x.beginPath(); x.arc(a, b, 1.6, 0, 7); x.fill(); });
  });
  T.pillar = cv(84, 200, (x) => {
    x.translate(42, 180);
    // base
    const st = (y: number, w: number, h: number, c1: string, c2: string) => { const g = x.createLinearGradient(-w / 2, 0, w / 2, 0); g.addColorStop(0, c2); g.addColorStop(0.35, c1); g.addColorStop(1, shade(c2, -0.3)); x.fillStyle = g; x.beginPath(); x.roundRect(-w / 2, y, w, h, 4); x.fill(); };
    st(-14, 70, 18, '#9aa2c4', '#4a5070');
    st(-150, 46, 140, '#8a92b4', '#3d4360');
    // flutes
    x.strokeStyle = 'rgba(20,24,44,.45)'; x.lineWidth = 2; for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(i * 8, -146); x.lineTo(i * 8, -16); x.stroke(); }
    x.strokeStyle = 'rgba(255,255,255,.12)'; for (let i = -2; i <= 2; i++) { x.beginPath(); x.moveTo(i * 8 - 2, -146); x.lineTo(i * 8 - 2, -16); x.stroke(); }
    st(-166, 64, 18, '#aab2d4', '#4a5070');
    // cracks + moss
    x.strokeStyle = 'rgba(10,12,26,.6)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(-10, -60); x.lineTo(-4, -50); x.lineTo(-9, -38); x.stroke();
    x.fillStyle = 'rgba(80,120,60,.7)'; x.beginPath(); x.ellipse(-18, -12, 12, 4, 0, 0, 7); x.fill();
    // crystal socket
    x.fillStyle = '#2a2f46'; x.beginPath(); x.ellipse(0, -96, 12, 20, 0, 0, 7); x.fill();
  });
  T.brazier = cv(64, 64, (x) => {
    x.translate(32, 40);
    x.fillStyle = '#1e2132'; x.beginPath(); x.moveTo(-10, 20); x.lineTo(-4, 4); x.lineTo(4, 4); x.lineTo(10, 20); x.fill();
    const g = x.createLinearGradient(-20, 0, 20, 0); g.addColorStop(0, '#3a3f58'); g.addColorStop(0.4, '#8a92b4'); g.addColorStop(1, '#2a2f44');
    x.fillStyle = g; x.beginPath(); x.moveTo(-20, -6); x.quadraticCurveTo(0, 14, 20, -6); x.closePath(); x.fill();
    x.fillStyle = '#d8a04a'; x.fillRect(-20, -8, 40, 3);
    x.fillStyle = '#ff7a1e'; x.beginPath(); x.ellipse(0, -6, 17, 4, 0, 0, 7); x.fill();
  });
  return T;
}

const EMB_PATH: Record<string, string> = {
  wolf: 'M12 30 L13 15 L18 21 L20 13 L22 21 L27 15 L28 30 L20 36 Z',
  star: 'M20 11 L23 19 L31 19 L25 24 L27 32 L20 27 L13 32 L15 24 L9 19 L17 19 Z',
  bolt: 'M23 10 L13 25 H19 L16 37 L28 20 H22 Z',
  crown: 'M11 30 L10 16 L15 22 L20 13 L25 22 L30 16 L29 30 Z',
  wing: 'M10 30 C12 20 20 14 31 12 C27 16 28 19 25 21 C28 21 27 25 23 26 C25 28 21 31 10 30 Z',
  flame: 'M20 9 C27 17 30 22 28 29 C26 36 14 36 12 29 C10 23 16 20 17 14 C20 19 22 20 20 9 Z',
  fang: 'M12 13 H28 L25 20 L22 34 L20 22 L18 34 L15 20 Z',
  gem: 'M20 10 L30 20 L20 36 L10 20 Z M10 20 H30',
};
export { EMB_PATH };

/** Hanging team banner (cloth with emblem) for the arena wall. */
export function bannerTexture(color: string, emblem: string): Texture {
  return cv(60, 120, (x) => {
    const g = x.createLinearGradient(0, 0, 60, 0); g.addColorStop(0, shade(color, -0.45)); g.addColorStop(0.45, color); g.addColorStop(1, shade(color, -0.55));
    x.fillStyle = '#c9a24a'; x.fillRect(2, 2, 56, 6);
    x.fillStyle = g; x.beginPath(); x.moveTo(6, 8); x.lineTo(54, 8); x.lineTo(54, 104); x.lineTo(30, 116); x.lineTo(6, 104); x.closePath(); x.fill();
    x.strokeStyle = '#ffd76a'; x.lineWidth = 2; x.beginPath(); x.moveTo(10, 12); x.lineTo(50, 12); x.lineTo(50, 101); x.lineTo(30, 111); x.lineTo(10, 101); x.closePath(); x.stroke();
    x.save(); x.translate(10, 30); x.scale(1, 1); x.fillStyle = 'rgba(255,255,255,.92)'; x.strokeStyle = 'rgba(0,0,0,.3)'; x.lineWidth = 1;
    const p = new Path2D(EMB_PATH[emblem] || EMB_PATH.star); x.fill(p); x.stroke(p); x.restore();
    x.fillStyle = 'rgba(0,0,0,.18)'; for (let i = 0; i < 4; i++) x.fillRect(14 + i * 10, 8, 2, 96);
  });
}
