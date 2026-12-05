// Turns the procedural champion painter into GPU textures: one atlas per
// champion + team colour (cape), plus a matching emissive atlas. Portraits for the
// DOM UI are cached data URLs.
import { Rectangle, Texture } from 'pixi.js';
import { CHAMPS } from '../data/champions.ts';
import { ANIM_FRAMES, ANIM_START, FRAME, TOTAL_FRAMES, poseFor, renderFrameInto, renderPortrait, type AnimName } from './champArt.ts';

export const SPRITE_RES = 2; // texture pixels per art unit
const EM_RES = 1;
const COLS = 7;
export interface ChampSprites { body: Texture[]; em: Texture[]; key: string; base: Texture[] }

const cache = new Map<string, ChampSprites>();
const MAX_CACHE = 14;

function buildAtlas(id: string, team: string, res: number, emissive: boolean) {
  const fw = FRAME.W * res, fh = FRAME.H * res, rows = Math.ceil(TOTAL_FRAMES / COLS);
  const cv = document.createElement('canvas');
  cv.width = fw * COLS; cv.height = fh * rows;
  const x = cv.getContext('2d');
  const anims = Object.keys(ANIM_FRAMES) as AnimName[];
  for (const a of anims) for (let i = 0; i < ANIM_FRAMES[a]; i++) {
    const n = ANIM_START[a] + i;
    renderFrameInto(x, (n % COLS) * fw, Math.floor(n / COLS) * fh, id, poseFor(id, a, i), res, team, emissive);
  }
  const base = Texture.from(cv);
  base.source.scaleMode = 'linear';
  const frames: Texture[] = [];
  for (let n = 0; n < TOTAL_FRAMES; n++) frames.push(new Texture({ source: base.source, frame: new Rectangle((n % COLS) * fw, Math.floor(n / COLS) * fh, fw, fh) }));
  return { frames, base };
}

export function getChampSprites(id: string, team: string): ChampSprites {
  const key = id + team;
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
  const b = buildAtlas(id, team, SPRITE_RES, false), e = buildAtlas(id, team, EM_RES, true);
  const s: ChampSprites = { body: b.frames, em: e.frames, key, base: [b.base, e.base] };
  cache.set(key, s);
  while (cache.size > MAX_CACHE) {
    const [k, old] = cache.entries().next().value;
    cache.delete(k);
    old.base.forEach((t) => t.destroy(true));
  }
  return s;
}

/** Frame index for a unit given the engine's animation timers. */
export function frameFor(u: any, time: number): number {
  if (u.cast > 0) return ANIM_START.cast + Math.min(4, Math.floor((1 - u.cast / 0.4) * 5));
  if (u.swing > 0) return ANIM_START.attack + Math.min(4, Math.floor((1 - u.swing / 0.22) * 5));
  if (u.hurt > 0.08) return ANIM_START.hurt;
  if (u.moving) return ANIM_START.walk + (Math.floor(u.walk * 0.95) % 6 + 6) % 6;
  return ANIM_START.idle + (Math.floor(time * 5 + u.id * 1.7) % 4);
}

const portraitCache: Record<string, string> = {};
/** Portrait data URL (one 128px image per champion, scaled by CSS). */
export function champPortrait(id: string, _size?: number): string {
  if (!portraitCache[id]) portraitCache[id] = renderPortrait(id, 128).toDataURL('image/png');
  return portraitCache[id];
}
/** Pre-render portraits in small batches so the loading bar can advance. */
export async function warmPortraits(onProgress: (k: number) => void) {
  for (let i = 0; i < CHAMPS.length; i++) {
    champPortrait(CHAMPS[i].id);
    onProgress((i + 1) / CHAMPS.length);
    if (i % 3 === 2) await new Promise((r) => setTimeout(r, 0));
  }
}
