# Bannerfall Arena Manager

An esports management game. Found a club, sign players, train them, pick a sponsor,
upgrade facilities, then master the ban/pick draft and watch your three champions
fight 3v3 for the Crown. Play a 7-week season, playoffs and an offseason (ageing,
retirements, contracts, balance patches), then do it again.

This is a full rebuild of the original single-file `bannerfall.html` (kept in the repo
for reference) as a Vite + TypeScript project rendered with **PixiJS 8** (WebGL), with
music and sound by **Tone.js**.

## Everything is generated

There are no image, font or audio files in the project.

- **Champions:** each of the 18 champions is drawn in code with Canvas2D: a jointed chibi
  skeleton with 2-bone IK legs, per-champion outfits, weapons and hats, and an outline
  pass. Each has a 21-frame atlas (idle 4, walk 6, attack 5, cast 5, hurt 1) and a
  separate emissive atlas for glowing parts. Atlases are recoloured per team.
- **Arena:** the floor, platforms, crown dais, pillars, braziers and banners are painted
  procedurally, then lit with a real-time lightmap. Ambient light is multiplied with
  additive point lights from the crown, braziers, spells, explosions and deaths.
  Emissive glow, particles, screen shake and flashes sit on top.
- **UI:** an HTML/CSS overlay using system font stacks only, with SVG emblems and icons
  defined inline.
- **Music:** five original pieces are sequenced live with Tone.js synths: menu
  ("Banners at Dusk"), draft ("War Room"), battle ("Steel and Crown", which speeds up in
  overtime), a victory fanfare and loop, and a defeat sting and loop.
- **Sound effects:** about 40 effects are synthesized from noise, FM bells, membranes,
  metal and pitch sweeps. Battle sounds are panned by where they happen in the arena.
  Volume and mute settings live in the Audio menu and are kept in localStorage.

## Run it

Requires Node 20 or newer.

```bash
npm ci --ignore-scripts
```

```bash
npm run dev
```

Then open http://localhost:5173. Other scripts:

| Script | What it does |
| --- | --- |
| `npm run build` | Typecheck, then bundle to `dist/` |
| `npm start` | Serve `dist/` with `server.mjs` (honours `PORT`) |
| `npm test` | Headless simulation of 3 full seasons with invariant and save checks |
| `npm run typecheck` | `tsc --noEmit` |

Two dev-only pages are served by `npm run dev` but not built: `/gallery.html`, a sheet of
every champion animation frame, and `/arena-test.html`, an AI battle (`?set=0..2&t=seconds`).

## Deploy to Railway

`railway.json` sets the build to `npm run build`, the start command to `npm start` and a
health check on `/healthz`. Connect the repo to a Railway service and deploy; no
environment variables are needed. Railway provides `PORT`.

`server.mjs` has no dependencies. It loads `dist/` into memory, pre-compresses it with
brotli and gzip, caches hashed assets as immutable, and sends a strict
Content-Security-Policy (`default-src 'self'`, no `unsafe-eval`, `connect-src 'self'`).
The finished game loads nothing from the internet. The build was checked in Chromium
with all non-local requests blocked: zero external requests, zero CSP violations.

## Saves

Progress autosaves to localStorage under the same key and format as the original
(`bannerfall_save_v1`), so existing careers carry over. Club → Export gives a save code
that Import accepts on any device. Codes from the original game import too.

## Project layout

```
src/
  core/      utilities (random, colour, formatting)
  data/      champions, teams, traits, tactics, facilities, sponsors
  game/      state and saves, players, league, draft AI and sims, season flow
  battle/    the real-time 3v3 battle engine (pure logic, no rendering)
  render/    Pixi app, champion art and atlases, arena painter, textures, ArenaView
  audio/     Tone.js music and sound effects
  ui/        screens, draft and match HUD, dialogs, title screen, action routing
  styles/    stylesheet
tests/       headless season test (runs on Node's type stripping)
server.mjs   production static server
```

Game logic (`game/`, `battle/`, `data/`) has no DOM dependencies, which is what lets the
headless test play whole seasons in Node.

See [DEPENDENCIES.md](DEPENDENCIES.md) for the package list and supply-chain notes.
