# Dependencies and supply-chain notes

## Direct dependencies (exact pins)

| Package | Version | Published | Role |
| --- | --- | --- | --- |
| pixi.js | 8.22.0 | 2026-10-01 | WebGL renderer (runtime, bundled) |
| tone | 15.1.22 | 2025-04-27 | Web Audio synthesis and sequencing (runtime, bundled) |
| vite | 7.3.7 | 2026-10-06 | Dev server and bundler (build only) |
| typescript | 5.9.3 | 2025-09-30 | Type checking (build only) |

`package.json` uses exact versions (no `^` or `~`), and `.npmrc` sets `save-exact=true`.

## How the tree was resolved and installed

- Every version was listed and checked before anything was installed.
- The lockfile was resolved with
  `npm install --package-lock-only --ignore-scripts --before=2026-11-07`, so every
  package in the tree, transitive ones included, was published at least four weeks
  before the build (2026-12-05).
- Packages were installed with `npm ci --ignore-scripts`. `.npmrc` sets
  `ignore-scripts=true`, so `npm ci` on Railway or any machine runs no install scripts.
  esbuild gets its binary from its platform package (`@esbuild/<platform>`), so it
  needs no postinstall step.
- `npm audit`: **found 0 vulnerabilities** (82 packages).
- `npm audit signatures` could not run in the build sandbox: its proxy blocked the
  registry key download. Run it on your own machine if you want registry signature
  verification.

## Runtime packages (17, shipped inside the bundle)

- @babel/runtime@7.29.13
- @pixi/colord@2.9.6
- @types/earcut@3.0.0
- @webgpu/types@0.1.74
- @xmldom/xmldom@0.8.15
- automation-events@7.1.19
- earcut@3.2.4
- eventemitter3@5.0.4
- gifuct-js@2.1.2
- ismobilejs@1.1.1
- js-binary-schema-parser@2.0.3
- parse-svg-path@0.2.0
- pixi.js@8.22.0
- standardized-audio-context@25.3.77
- tiny-lru@11.4.7
- tone@15.1.22
- tslib@2.9.1

None of these is fetched at runtime: Vite bundles them into `dist/assets`.

## Build-only packages (12 plus 53 optional platform binaries)

- @types/estree@1.0.10
- esbuild@0.28.2
- fdir@6.5.0
- nanoid@3.3.20
- picocolors@1.1.1
- picomatch@4.0.7
- postcss@8.5.32
- rollup@4.68.0
- source-map-js@1.2.2
- tinyglobby@0.2.17
- typescript@5.9.3
- vite@7.3.7

Platform binaries (npm installs only the one matching the OS):
@esbuild/aix-ppc64@0.28.2, @esbuild/android-arm64@0.28.2, @esbuild/android-arm@0.28.2, @esbuild/android-x64@0.28.2, @esbuild/darwin-arm64@0.28.2, @esbuild/darwin-x64@0.28.2, @esbuild/freebsd-arm64@0.28.2, @esbuild/freebsd-x64@0.28.2, @esbuild/linux-arm64@0.28.2, @esbuild/linux-arm@0.28.2, @esbuild/linux-ia32@0.28.2, @esbuild/linux-loong64@0.28.2, @esbuild/linux-mips64el@0.28.2, @esbuild/linux-ppc64@0.28.2, @esbuild/linux-riscv64@0.28.2, @esbuild/linux-s390x@0.28.2, @esbuild/linux-x64@0.28.2, @esbuild/netbsd-arm64@0.28.2, @esbuild/netbsd-x64@0.28.2, @esbuild/openbsd-arm64@0.28.2, @esbuild/openbsd-x64@0.28.2, @esbuild/openharmony-arm64@0.28.2, @esbuild/sunos-x64@0.28.2, @esbuild/win32-arm64@0.28.2, @esbuild/win32-ia32@0.28.2, @esbuild/win32-x64@0.28.2, @rollup/rollup-android-arm-eabi@4.68.0, @rollup/rollup-android-arm64@4.68.0, @rollup/rollup-android-x64@4.68.0, @rollup/rollup-darwin-arm64@4.68.0, @rollup/rollup-darwin-x64@4.68.0, @rollup/rollup-freebsd-arm64@4.68.0, @rollup/rollup-freebsd-x64@4.68.0, @rollup/rollup-linux-arm-gnueabihf@4.68.0, @rollup/rollup-linux-arm-musleabihf@4.68.0, @rollup/rollup-linux-arm64-gnu@4.68.0, @rollup/rollup-linux-arm64-musl@4.68.0, @rollup/rollup-linux-loong64-gnu@4.68.0, @rollup/rollup-linux-loong64-musl@4.68.0, @rollup/rollup-linux-ppc64-gnu@4.68.0, @rollup/rollup-linux-ppc64-musl@4.68.0, @rollup/rollup-linux-riscv64-gnu@4.68.0, @rollup/rollup-linux-riscv64-musl@4.68.0, @rollup/rollup-linux-s390x-gnu@4.68.0, @rollup/rollup-linux-x64-gnu@4.68.0, @rollup/rollup-linux-x64-musl@4.68.0, @rollup/rollup-openbsd-x64@4.68.0, @rollup/rollup-openharmony-arm64@4.68.0, @rollup/rollup-win32-arm64-msvc@4.68.0, @rollup/rollup-win32-ia32-msvc@4.68.0, @rollup/rollup-win32-x64-gnu@4.68.0, @rollup/rollup-win32-x64-msvc@4.68.0, fsevents@2.3.3

## Runtime network behaviour

- No CDN, web font, analytics or external URL is referenced by the page.
- `server.mjs` sends `Content-Security-Policy: default-src 'self'; script-src 'self';
  connect-src 'self'; img-src 'self' data: blob:; worker-src 'self' blob:; ...`, so the
  browser refuses any outside request even if one were attempted.
- Pixi is loaded through `pixi.js/unsafe-eval`, its CSP-compatible path, so no
  `'unsafe-eval'` is needed.
- Tone.js is imported only after the player's first click or keypress, because it
  creates an AudioContext as soon as it loads.
- The two `http(s)://` strings in the bundle are inert text: Pixi's console banner and a
  Tone.js docs link inside a warning message.
- The only requests the page makes are to its own `/api/*` (accounts and cloud saves),
  which `connect-src 'self'` allows. The production build was rechecked after accounts
  were added: zero external requests, zero CSP violations.

## Accounts: no new packages

The accounts system adds **no dependencies**. It uses only Node built-ins:
`node:sqlite` for storage, `node:crypto` for scrypt password hashing, random tokens,
SHA-256 and constant-time comparison, and `node:http` for the server. `node:sqlite`
needs Node 22.13 or newer, so `package.json` sets `"engines": { "node": ">=22.13.0" }`.
It is still flagged experimental in Node 22, so `npm start` passes
`--disable-warning=ExperimentalWarning` to keep the logs clean. `npm audit` is unchanged.
