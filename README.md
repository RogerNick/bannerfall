# Bannerfall Arena Manager

An esports management game. Found a club, sign players, train them, pick a sponsor,
upgrade facilities, then master the ban/pick draft and watch your three champions
fight 3v3 for the Crown. Play a 7-week season, playoffs and an offseason (ageing,
retirements, contracts, balance patches), then do it again.

New players get a guided tutorial, and accounts let you keep careers in the cloud and
continue them on any device.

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

Requires Node 22.13 or newer (accounts use the built-in `node:sqlite`). `.node-version` pins Railway to Node 22.

```bash
npm ci --ignore-scripts
```

```bash
npm run dev
```

Then open http://localhost:5173. The dev server also runs the accounts API, storing data
in `./data` (or `DATA_DIR`). Other scripts:

| Script | What it does |
| --- | --- |
| `npm run build` | Typecheck, then bundle to `dist/` |
| `npm start` | Serve `dist/` with `server.mjs` (honours `PORT`) |
| `npm test` | Headless simulation of 3 full seasons with invariant and save checks, then 42 accounts API checks |
| `npm run typecheck` | `tsc --noEmit` |

Two dev-only pages are served by `npm run dev` but not built: `/gallery.html`, a sheet of
every champion animation frame, and `/arena-test.html`, an AI battle (`?set=0..2&t=seconds`).

## Deploy to Railway

`railway.json` sets the build to `npm run build`, the start command to `npm start` and a
health check on `/healthz`. Railway provides `PORT`.

**Attach a Volume so accounts survive redeploys.** Railway's disk is wiped on every
deploy. In the service, open the command palette (or right-click the service) → *Attach
Volume*, and mount it at `/data`. The server picks up the mount path automatically from
`RAILWAY_VOLUME_MOUNT_PATH`. You can also set `DATA_DIR` yourself. Without a Volume the
game still works, but accounts and cloud saves are lost on each deploy, and the server
logs a warning about it at startup.

`server.mjs` has no dependencies. It loads `dist/` into memory, pre-compresses it with
brotli and gzip, caches hashed assets as immutable, and sends a strict
Content-Security-Policy (`default-src 'self'`, no `unsafe-eval`, `connect-src 'self'`).
The finished game loads nothing from the internet. The build was checked in Chromium
with all non-local requests blocked: zero external requests, zero CSP violations.

## Tutorial and Guide

The first time a career opens, the game offers a guided tour. A spotlight walks through
every screen (22 steps), then coaching continues in context: the first draft (8 steps),
lineups, the first battle (paused while it explains the arena, the Crown and scoring),
the first result and the end of the first week. **Skip tutorial** is on every step (or
press Esc), and skipping ends the whole tutorial. → / Enter and ← move between steps.

The **Guide** screen (and *How to play* on the title) is the full rulebook: seasons and
prize money, the draft, battles, what makes a champion strong, every role and champion,
traits, training, the market, money and fans, facilities, sponsors, tactics, the
offseason, saving and controls. *Replay the tutorial* is at the top.

## Accounts and saves

Progress autosaves to localStorage under the same key and format as the original
(`bannerfall_save_v1`), so existing careers carry over. Club → Export gives a save code
that Import accepts on any device. Codes from the original game import too.

**Accounts** (Sign in, top right) keep up to 5 careers per account. A linked career
uploads automatically about 1.5 seconds after each change, and on the title screen you can
continue any of them on any device. If the same career is changed on two devices, the
game asks which copy to keep. Signing in offers to upload a career that is only on this
device. The account window also handles changing your password, signing out and deleting
the account.

How it is built (no new packages, in `server/`):

- Node's built-in SQLite (`node:sqlite`) stores users, sessions and saves.
- Passwords are hashed with scrypt (N=2^15, r=8, p=1) and a per-user salt. Sign-in
  takes the same time whether or not the username exists.
- Sessions use a random token in an HttpOnly, SameSite=Lax cookie, Secure over HTTPS,
  with 30 days of sliding expiry. The database stores only a SHA-256 of the token.
- Writes must be JSON with a matching Origin, which blocks cross-site form posts.
- Rate limits: sign-in and sign-up attempts per IP, failed sign-ins per username, and
  save writes per user. Saves are capped at 2 MB each.
- Saves carry a version number, so a stale device can't silently overwrite newer
  progress.

## Project layout

```
src/
  core/      utilities (random, colour, formatting)
  data/      champions, teams, traits, tactics, facilities, sponsors
  game/      state and saves, players, league, draft AI and sims, season flow
  battle/    the real-time 3v3 battle engine (pure logic, no rendering)
  render/    Pixi app, champion art and atlases, arena painter, textures, ArenaView
  audio/     Tone.js music and sound effects
  net/       account client: sign-in, cloud careers, autosync, conflicts
  ui/        screens, draft and match HUD, dialogs, title screen, tutorial, guide, action routing
  styles/    stylesheet
server/      accounts API (api.mjs) and SQLite store (store.mjs)
tests/       headless season test (runs on Node's type stripping) and accounts API test
server.mjs   production server: static files plus /api
```

Game logic (`game/`, `battle/`, `data/`) has no DOM dependencies, which is what lets the
headless test play whole seasons in Node.

See [DEPENDENCIES.md](DEPENDENCIES.md) for the package list and supply-chain notes.
