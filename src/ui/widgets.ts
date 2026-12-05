// Small DOM helpers and widgets (avatars, emblems, icons, toasts, modals).
import { U, shade } from '../core/util.ts';
import { ROLES } from '../data/champions.ts';
import type { Player, Team } from '../game/state.ts';
import { EMB_PATH } from '../render/textures.ts';

export const $ = (s: string) => document.querySelector(s) as HTMLElement;
export function avatar(p: Player, s = 44) {
  const h = p.hue;
  return `<div class="avatar" style="width:${s}px;height:${s}px;font-size:${s * 0.48}px;background:linear-gradient(135deg,hsl(${h} 70% 52%),hsl(${(h + 50) % 360} 65% 24%))">${U.esc(p.tag[0])}</div>`;
}
export function emblem(t: Omit<Partial<Team>, 'id'> & { id?: any; name: string; color: string; emblem: string }, s = 36) {
  const gid = 'eg' + String(t.id ?? t.name).replace(/[^a-z0-9]/gi, '') + s;
  return `<svg width="${s}" height="${s * 1.15}" viewBox="0 0 40 46" role="img" aria-label="${U.esc(t.name)} emblem"><defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(t.color, 0.15)}"/><stop offset=".55" stop-color="${t.color}"/><stop offset="1" stop-color="${shade(t.color, -0.5)}"/></linearGradient></defs><path d="M20 2 L37 8 V22 C37 33 29 40 20 44 C11 40 3 33 3 22 V8 Z" fill="url(#${gid})" stroke="rgba(255,255,255,.6)" stroke-width="1.5"/><path d="M20 5 L34 10 V22 C34 31 27 37 20 40.5" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="1"/><path d="${EMB_PATH[t.emblem] || EMB_PATH.star}" fill="rgba(255,255,255,.94)" stroke="rgba(0,0,0,.25)" stroke-width="1"/></svg>`;
}
export function stars(pot: number) { const n = Math.round(pot / 20); return `<span class="stars" title="Potential ${pot}">${'★'.repeat(n)}<span style="opacity:.25">${'★'.repeat(5 - n)}</span></span>`; }
export function condCol(c: number) { return c > 70 ? 'var(--good)' : c > 45 ? 'var(--gold)' : 'var(--bad)'; }
export function roleTag(r: string) { return `<span class="tag" style="color:${ROLES[r].color}">${r}</span>`; }
export function toast(s: string) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = s;
  $('#toastRoot').appendChild(d); setTimeout(() => d.remove(), 2600);
}
export function modal(html: string) { $('#modalRoot').innerHTML = `<div class="modal" role="dialog" aria-modal="true"><div class="card">${html}</div></div>`; ($('#modalRoot .card [data-act]') as HTMLElement)?.focus?.(); }
export function closeModal() { $('#modalRoot').innerHTML = ''; }
const ICONS: Record<string, string> = {
  home: 'M3 11 L12 3 L21 11 V21 H14 V14 H10 V21 H3 Z', roster: 'M8 11 a4 4 0 1 0 0-8 a4 4 0 1 0 0 8 M1 21 c0-4 3-7 7-7 s7 3 7 7 Z M17 11 a3 3 0 1 0 0-6 M16 14 c4 0 7 3 7 7 h-5',
  training: 'M2 10 H5 V14 H2 Z M5 7 H8 V17 H5 Z M8 11 H16 V13 H8 Z M16 7 H19 V17 H16 Z M19 10 H22 V14 H19 Z', market: 'M3 7 H21 L19 17 H5 Z M8 7 V4 H16 V7 M9 21 a1.5 1.5 0 1 0 0-.1 M16 21 a1.5 1.5 0 1 0 0-.1',
  facilities: 'M2 21 V9 L8 5 V9 L14 5 V9 L20 5 V21 Z', league: 'M7 4 H17 V8 C17 12 14 14 12 14 C10 14 7 12 7 8 Z M12 14 V18 M8 21 H16 L15 18 H9 Z M7 6 H3 C3 9 5 10 7 10 M17 6 H21 C21 9 19 10 17 10',
  champions: 'M12 2 L15 9 L22 9 L16 14 L18 21 L12 17 L6 21 L8 14 L2 9 L9 9 Z', club: 'M12 2 L21 6 V12 C21 17 17 21 12 22 C7 21 3 17 3 12 V6 Z',
  sound: 'M4 9 H8 L13 5 V19 L8 15 H4 Z M16 9 C17.5 10.5 17.5 13.5 16 15 M18.5 6.5 C21.5 9.5 21.5 14.5 18.5 17.5',
  mute: 'M4 9 H8 L13 5 V19 L8 15 H4 Z M16 9 L21 15 M21 9 L16 15',
  user: 'M12 12 a4.5 4.5 0 1 0 0-9 a4.5 4.5 0 1 0 0 9 M3.5 21 c0-4.5 3.8-7 8.5-7 s8.5 2.5 8.5 7',
  cloud: 'M7 18 H17.5 a4 4 0 0 0 .5-7.97 A6 6 0 0 0 6.4 9.1 A4.5 4.5 0 0 0 7 18 Z',
  guide: 'M4 4.5 C6.5 3.5 9.5 3.5 12 5 C14.5 3.5 17.5 3.5 20 4.5 V19.5 C17.5 18.5 14.5 18.5 12 20 C9.5 18.5 6.5 18.5 4 19.5 Z M12 5 V20',
};
export const icon = (k: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${ICONS[k]}"/></svg>`;
