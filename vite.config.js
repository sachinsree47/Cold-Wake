import { defineConfig } from 'vite';

// three.js is pure ESM, so Vite's dependency pre-bundling is switched off entirely. That keeps the
// dev server stateless (no optimizer cache to race on), which lets tools/shot.mjs and tools/e2e.mjs
// spin up several throwaway servers side by side.
export default defineConfig({
  base: './',
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { port: 5173, host: 'localhost' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
});
