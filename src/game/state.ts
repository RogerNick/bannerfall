// Global career state. `G` is a live ES-module binding: importers always see the
// current career after setG()/loadSave(). The save format is identical to the
// original single-file game, so old save codes import cleanly.
export interface PlayerStats { k: number; d: number; a: number; games: number; mvp: number; dmg: number }
export interface Player {
  id: string; name: string; tag: string; age: number; atk: number; def: number; pot: number;
  mastery: Record<string, number>; trait: string | null; cond: number; salary: number; years: number; hue: number;
  stats: PlayerStats; career: { k: number; d: number; a: number; games: number; mvp: number; titles: number };
  lastGain?: string;
}
export interface Team {
  id?: number; name: string; abbr: string; color: string; emblem: string; user: boolean; roster: Player[];
  starters: string[]; tactic: string; w: number; l: number; gw: number; gl: number;
}
export interface Sponsor { name: string; weekly: number; win: number; title: number; style: string }
export interface Playoffs {
  semis: number[][]; semiRes: ({ winner: number; score: number[] } | null)[]; final: number[] | null;
  finalRes: { winner: number; score: number[] } | null; champion: number | null; stage: string; seeds: number[];
}
export interface PatchMod { hp: number; atk: number }
export interface Game {
  v: number; season: number; week: number; phase: string; money: number; fans: number; user: number; teams: Team[];
  freeAgents: Player[]; facilities: Record<string, number>; training: Record<string, string>;
  news: { s: string; type: string; when: string }[];
  champStats: Record<string, { pick: number; ban: number; win: number; games: number }>;
  patch: { mods: Record<string, PatchMod>; notes: string[] }; playoffs: Playoffs | null;
  sponsor: Sponsor | null; sponsorOffers: Sponsor[] | null;
  history: { season: number; champ: string; place: number }[]; schedule: number[][][];
  results: { season: number; week: number; a: number; b: number; wa: number; wb: number; kind: string }[];
  finance: { when: string; inc: number; exp: number }[]; sound: boolean;
  expiring?: string[]; offLines?: string[];
}

export let G: Game = null;
export let PATCH: Record<string, PatchMod> = {};
export function setG(g: Game) { G = g; }
export function setPatch(p: Record<string, PatchMod>) { PATCH = p || {}; }

export const SAVE_KEY = 'bannerfall_save_v1';
const mem: Record<string, string> = {};
export const store = {
  get(): string | null { try { return globalThis.localStorage ? localStorage.getItem(SAVE_KEY) : mem[SAVE_KEY] ?? null; } catch { return null; } },
  set(v: string) { try { if (globalThis.localStorage) localStorage.setItem(SAVE_KEY, v); else mem[SAVE_KEY] = v; } catch { /* storage full or blocked */ } },
  del() { try { if (globalThis.localStorage) localStorage.removeItem(SAVE_KEY); else delete mem[SAVE_KEY]; } catch { /* ignore */ } },
};
let saveHook: ((json: string) => void) | null = null;
/** Lets the UI layer react to saves (cloud sync) without the game logic knowing about it. */
export function setSaveHook(fn: ((json: string) => void) | null) { saveHook = fn; }
export function save() { if (!G) return; const json = JSON.stringify(G); store.set(json); if (saveHook) saveHook(json); }
export function loadSave(str: string | null): boolean {
  try {
    const g = JSON.parse(str);
    if (!g || !g.teams) return false;
    G = g;
    PATCH = (G.patch && G.patch.mods) || {};
    return true;
  } catch {
    return false;
  }
}
export const userTeam = () => G.teams[G.user];
export const pById = (id: string): Player | undefined => {
  for (const t of G.teams) { const p = t.roster.find((x) => x.id === id); if (p) return p; }
  return G.freeAgents.find((x) => x.id === id);
};
/** Save codes: base64 of UTF-8 JSON, same as v1. */
export function exportCode(): string {
  const bytes = new TextEncoder().encode(JSON.stringify(G));
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function importCode(code: string): boolean {
  try {
    const bin = atob(code.trim());
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return loadSave(new TextDecoder().decode(bytes));
  } catch {
    return false;
  }
}
