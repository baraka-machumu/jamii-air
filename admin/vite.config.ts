import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The portal is served as static files from nginx behind the IP allowlist (Plan 4.7); in
// development Vite proxies /api to the local API, so the browser makes same-origin requests and
// the admin session cookie-less Bearer flow needs no CORS setup.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.ADMIN_API_URL ?? 'http://localhost:3000', changeOrigin: true } },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    globals: true,
    css: false,
    // Vitest owns the unit tests under src/; Playwright owns e2e/*.spec.ts (`npm run e2e`).
    // Without this, vitest's default pattern also collects the Playwright spec and every
    // `npm test` ends in a failed suite, which would hide a real one.
    include: ['src/**/*.test.{ts,tsx}'],
    // The page tests drive the whole portal through user-event and take about 3 s alone; with every
    // file running in parallel they crossed the 5 s default and failed now and then (the Dashboard
    // KPI test since K1.6, the Rooms and Seller applications pages since K6a), never alone.
    testTimeout: 15_000,
  },
});
