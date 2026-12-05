import { defineConfig } from 'vite';

// Everything (code, generated art, audio synthesis) is bundled locally.
// The built game makes no network requests at runtime.
export default defineConfig({
  base: './',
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
