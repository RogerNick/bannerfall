// Guided tutorial engine: a spotlight on one element at a time with an explanation card.
// Tours are skippable at every step; skipping ends the whole tutorial (replay from Guide).
import { sfx } from '../audio/audio.ts';
import { toast } from './widgets.ts';

export interface Step {
  title: string;
  body: string;
  /** CSS selector or function returning the element to highlight. Omit for a centred card. */
  target?: string | (() => Element | null);
  /** Runs before the step is shown (e.g. switch screens). */
  before?: () => void;
  /** Skip this step when it returns true (e.g. the sponsor is already chosen). */
  skipIf?: () => boolean;
  pad?: number;
  wide?: boolean;
}
export type TourId = 'main' | 'draft' | 'lineup' | 'battle' | 'results' | 'week';

const KEY = 'bannerfall_tutorial';
type Flags = { offered?: boolean; skipped?: boolean } & Partial<Record<TourId, boolean>>;
let flags: Flags = {};
try { flags = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { flags = {}; }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(flags)); } catch { /* ignore */ } };

export const tutorialFlags = () => flags;
export function markOffered() { flags.offered = true; persist(); }
/** Should this part of the tutorial run now? */
export const wants = (id: TourId) => !flags.skipped && !flags[id] && (id === 'main' || flags.offered === true);
export function resetTutorial() { flags = { offered: true }; persist(); }
export function skipTutorial() { flags = { offered: true, skipped: true }; persist(); }

let active: { id: TourId; steps: Step[]; i: number; onEnd?: (skipped: boolean) => void } | null = null;
const waiters: (() => void)[] = [];
export const tourActive = () => !!active;
/** Run fn once no tour is on screen (immediately if none). */
export function afterTour(fn: () => void) { if (active) waiters.push(fn); else fn(); }

let root: HTMLElement, hole: HTMLElement, card: HTMLElement, block: HTMLElement, tick = 0;
function ensureDom() {
  if (root) return;
  root = document.createElement('div'); root.id = 'tut'; root.hidden = true;
  root.innerHTML = '<div class="tut-block"></div><div class="tut-hole" aria-hidden="true"></div><div class="tut-card" role="dialog" aria-modal="true" aria-labelledby="tutTitle" aria-describedby="tutBody"></div>';
  document.body.appendChild(root);
  block = root.querySelector('.tut-block'); hole = root.querySelector('.tut-hole'); card = root.querySelector('.tut-card');
  card.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('[data-tut]') as HTMLElement; if (!b) return;
    e.stopPropagation();
    const a = b.dataset.tut;
    if (a === 'next') next(); else if (a === 'back') back(); else if (a === 'skip') skip();
  });
  block.addEventListener('click', () => { card.classList.remove('nudge'); void card.offsetWidth; card.classList.add('nudge'); });
  document.addEventListener('keydown', (e) => {
    if (!active) return;
    if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopImmediatePropagation(); back(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); skip(); }
  }, true);
  window.addEventListener('resize', () => active && place());
  window.addEventListener('scroll', () => active && place(), true);
}

export function runTour(id: TourId, steps: Step[], onEnd?: (skipped: boolean) => void) {
  ensureDom();
  if (active) { waiters.push(() => runTour(id, steps, onEnd)); return; }
  active = { id, steps, i: -1, onEnd };
  root.hidden = false; document.body.classList.add('touring');
  clearInterval(tick); tick = window.setInterval(() => active && place(), 300);
  go(1);
}

function go(dir: 1 | -1) {
  const A = active; if (!A) return;
  let i = A.i + dir;
  while (i >= 0 && i < A.steps.length && A.steps[i].skipIf?.()) i += dir;
  if (i < 0) return;
  if (i >= A.steps.length) { finish(false); return; }
  A.i = i;
  const s = A.steps[i];
  s.before?.();
  const visible = A.steps.filter((x) => !x.skipIf?.());
  const n = visible.indexOf(s) + 1, total = visible.length, last = i === A.steps.length - 1 || A.steps.slice(i + 1).every((x) => x.skipIf?.());
  card.className = 'tut-card' + (s.wide ? ' wide' : '');
  card.innerHTML = `<div class="tut-top"><span class="tut-n">${n} / ${total}</span><button class="tut-skip" data-tut="skip" type="button">Skip tutorial</button></div>
    <h3 id="tutTitle">${s.title}</h3><div id="tutBody" class="tut-body">${s.body}</div>
    <div class="tut-prog"><i style="width:${(n / total) * 100}%"></i></div>
    <div class="tut-btns">${n > 1 ? '<button class="btn small" data-tut="back" type="button">Back</button>' : '<span></span>'}<button class="btn small primary" data-tut="next" type="button">${last ? 'Got it' : 'Next'}</button></div>`;
  const el = targetEl(s);
  if (el) el.scrollIntoView({ block: 'center', inline: 'nearest' });
  requestAnimationFrame(() => { place(); (card.querySelector('[data-tut=next]') as HTMLElement)?.focus({ preventScroll: true }); });
  sfx('tick');
}
const next = () => go(1), back = () => go(-1);
function skip() {
  skipTutorial();
  finish(true);
  sfx('release');
  toast('Tutorial skipped. You can replay it any time from the Guide.');
}
function finish(skipped: boolean) {
  const A = active; if (!A) return;
  if (!skipped) { flags[A.id] = true; persist(); }
  active = null; root.hidden = true; document.body.classList.remove('touring'); clearInterval(tick);
  A.onEnd?.(skipped);
  while (!active && waiters.length) waiters.shift()!();
}

function targetEl(s: Step): Element | null {
  if (!s.target) return null;
  const el = typeof s.target === 'string' ? document.querySelector(s.target) : s.target();
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width || r.height ? el : null;
}
function place() {
  const A = active; if (!A) return;
  const s = A.steps[A.i], el = targetEl(s);
  const vw = innerWidth, vh = innerHeight;
  let cw = Math.min(s.wide ? 520 : 400, vw - 24);
  card.style.width = cw + 'px';
  let ch = card.offsetHeight;
  if (!el) {
    hole.style.display = 'none'; block.classList.add('dim');
    card.style.left = (vw - cw) / 2 + 'px'; card.style.top = Math.max(12, (vh - ch) / 2) + 'px';
    return;
  }
  block.classList.remove('dim'); hole.style.display = 'block';
  const pad = s.pad ?? 8, r = el.getBoundingClientRect();
  const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad), w = Math.min(vw - 8, r.right + pad) - x, h = Math.min(vh - 8, r.bottom + pad) - y;
  Object.assign(hole.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  // first side with room for the whole card; otherwise the clamped spot that hides the least of the target
  const pick = () => {
    const cands: [number, number][] = [
      [x + w / 2 - cw / 2, y + h + 12], [x + w / 2 - cw / 2, y - ch - 12],
      [x + w + 12, y + h / 2 - ch / 2], [x - cw - 12, y + h / 2 - ch / 2],
      [vw - cw - 12, vh - ch - 12], [12, vh - ch - 12], [vw - cw - 12, 12], [12, 12],
    ];
    const clamp = ([cx, cy]: [number, number]): [number, number] => [Math.max(12, Math.min(vw - cw - 12, cx)), Math.max(12, Math.min(vh - ch - 12, cy))];
    const overlap = ([cx, cy]: [number, number]) => Math.max(0, Math.min(cx + cw, x + w) - Math.max(cx, x)) * Math.max(0, Math.min(cy + ch, y + h) - Math.max(cy, y));
    let best = clamp(cands[0]), bestO = Infinity;
    for (const c of cands) { const k = clamp(c), o = overlap(k); if (o < bestO - 1) { best = k; bestO = o; } if (o === 0) break; }
    return { best, bestO };
  };
  let { best, bestO } = pick();
  if (bestO > 0 && cw > 300) { // try a narrower card beside the target before covering it
    const prev = { cw, ch, best, bestO };
    cw = 300; card.style.width = cw + 'px'; ch = card.offsetHeight;
    ({ best, bestO } = pick());
    if (bestO >= prev.bestO) { ({ cw, ch, best, bestO } = prev); card.style.width = cw + 'px'; }
  }
  const [cx, cy] = best;
  card.style.left = cx + 'px'; card.style.top = cy + 'px';
}
