import { defineConfig, type Plugin } from 'vite';

// In development, serve the same accounts API the production server uses (data in ./data).
function accountsApi(): Plugin {
  return {
    name: 'bannerfall-accounts-api',
    async configureServer(server) {
      // @ts-ignore plain ESM module without type declarations
      const { createApi } = await import('./server/api.mjs');
      const api = createApi({ dataDir: (globalThis as any).process?.env?.DATA_DIR || './data' });
      server.middlewares.use((req: any, res: any, next: () => void) => { if (req.url && req.url.startsWith('/api/')) api.handle(req, res); else next(); });
    },
  };
}

// Everything (code, generated art, audio synthesis) is bundled locally.
// The built game makes no network requests at runtime.
export default defineConfig({
  base: './',
  plugins: [accountsApi()],
  build: {
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1800,
    rollupOptions: {
      output: {
        manualChunks: { pixi: ['pixi.js'], tone: ['tone'] },
      },
    },
  },
  server: { host: true, port: 5173 },
  preview: { port: 4173 },
});
