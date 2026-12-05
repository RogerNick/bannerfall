// Zero-dependency server for the built game (dist/) plus the accounts API (/api/*).
// Used by `npm start` and Railway. Static files are read and pre-compressed once at
// startup; the game talks only to this same origin, which the CSP enforces.
import { createServer } from 'node:http';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname, resolve, sep } from 'node:path';
import { gzipSync, brotliCompressSync, constants as Z } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { createApi } from './server/api.mjs';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), 'dist');
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
// Account data. On Railway, attach a Volume: its mount path is picked up automatically.
const DATA_DIR = resolve(process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || join(fileURLToPath(new URL('.', import.meta.url)), 'data'));
if (process.env.RAILWAY_ENVIRONMENT && !process.env.RAILWAY_VOLUME_MOUNT_PATH && !process.env.DATA_DIR) {
  console.warn('WARNING: no Railway Volume is attached. Accounts and cloud saves will be wiped on every deploy. Add a Volume to this service (any mount path).');
}
const api = createApi({ dataDir: DATA_DIR, trustProxy: !!(process.env.RAILWAY_ENVIRONMENT || process.env.TRUST_PROXY) });

if (!existsSync(join(ROOT, 'index.html'))) {
  console.error('dist/index.html not found. Run `npm run build` first.');
  process.exit(1);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8', '.map': 'application/json', '.webmanifest': 'application/manifest+json',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.map', '.webmanifest']);

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'", // inline style attributes are used for team colours
  "img-src 'self' data: blob:",       // portraits and textures are generated into data/blob URLs
  "media-src 'self' blob:",
  "worker-src 'self' blob:",          // Tone.js runs its clock in a blob worker
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join('; ');

const SECURITY = {
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
};

// Load every file under dist/ into memory with gzip and brotli variants.
const files = new Map();
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { walk(full); continue; }
    const ext = extname(name).toLowerCase();
    const body = readFileSync(full);
    const url = '/' + full.slice(ROOT.length + 1).split(sep).join('/');
    const entry = { body, type: TYPES[ext] || 'application/octet-stream', immutable: url.startsWith('/assets/') };
    if (COMPRESSIBLE.has(ext) && body.length > 512) {
      entry.gz = gzipSync(body, { level: 9 });
      entry.br = brotliCompressSync(body, { params: { [Z.BROTLI_PARAM_QUALITY]: 11, [Z.BROTLI_PARAM_SIZE_HINT]: body.length } });
    }
    files.set(url, entry);
  }
})(ROOT);

const server = createServer(async (req, res) => {
  for (const [k, v] of Object.entries(SECURITY)) res.setHeader(k, v);
  if (req.url.startsWith('/api/')) { await api.handle(req, res); return; }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (path === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('ok'); return; }
  if (path.endsWith('/')) path += 'index.html';
  const f = files.get(path) || (extname(path) ? null : files.get('/index.html'));
  if (!f) { res.writeHead(404, { 'Content-Type': 'text/plain', ...SECURITY }).end('Not found'); return; }
  const accept = String(req.headers['accept-encoding'] || '');
  let body = f.body, enc = null;
  if (f.br && /\bbr\b/.test(accept)) { body = f.br; enc = 'br'; }
  else if (f.gz && /\bgzip\b/.test(accept)) { body = f.gz; enc = 'gzip'; }
  const headers = {
    'Content-Type': f.type, 'Content-Length': body.length, Vary: 'Accept-Encoding',
    'Cache-Control': f.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    ...SECURITY,
  };
  if (enc) headers['Content-Encoding'] = enc;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
});
server.listen(PORT, HOST, () => console.log(`Bannerfall serving ${files.size} files on http://${HOST}:${PORT} (account data in ${DATA_DIR})`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => { api.close(); process.exit(0); }));
