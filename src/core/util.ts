// Small shared helpers (ported from the original single-file build).
export const U = {
  clamp: (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)),
  lerp: (a: number, b: number, t: number) => a + (b - a) * t,
  dist: (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y),
  rnd: (a: number, b: number) => a + Math.random() * (b - a),
  ri: (a: number, b: number) => Math.floor(a + Math.random() * (b - a + 1)),
  pick: <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)],
  shuffle: <T>(arr: readonly T[]): T[] => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  },
  esc: (s: unknown) =>
    String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
  money: (k: number) =>
    (k < 0 ? '-' : '') + '$' + (Math.abs(k) >= 1000 ? (Math.abs(k) / 1000).toFixed(2) + 'M' : Math.round(Math.abs(k)) + 'K'),
  uid: (() => {
    let n = 1;
    return () => 'id' + (Date.now() % 1e7) + '_' + n++;
  })(),
};

/** Darken (f<0) or lighten (f>0) a #rrggbb colour. Returns rgb() string. */
export function shade(hex: string, f: number): string {
  const [r, g, b] = shadeRGB(hex, f);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
export function shadeRGB(hex: string, f: number): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16,
    g = (n >> 8) & 255,
    b = n & 255;
  if (f < 0) {
    r *= 1 + f;
    g *= 1 + f;
    b *= 1 + f;
  } else {
    r += (255 - r) * f;
    g += (255 - g) * f;
    b += (255 - b) * f;
  }
  return [r, g, b];
}
export function hexNum(hex: string): number {
  return parseInt(hex.slice(1), 16);
}
export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
export function mix(a: string, b: string, t: number): string {
  const x = parseInt(a.slice(1), 16),
    y = parseInt(b.slice(1), 16);
  const r = Math.round(((x >> 16) & 255) * (1 - t) + ((y >> 16) & 255) * t);
  const g = Math.round(((x >> 8) & 255) * (1 - t) + ((y >> 8) & 255) * t);
  const bb = Math.round((x & 255) * (1 - t) + (y & 255) * t);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bb).toString(16).slice(1);
}
export function hueOf(hex: string): number {
  const n = parseInt(hex.slice(1), 16),
    r = (n >> 16) / 255,
    gg = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255,
    mx = Math.max(r, gg, b),
    mn = Math.min(r, gg, b),
    d = mx - mn;
  if (d < 0.08) return -1;
  const h = mx === r ? ((gg - b) / d) % 6 : mx === gg ? (b - r) / d + 2 : (r - gg) / d + 4;
  return (h * 60 + 360) % 360;
}
