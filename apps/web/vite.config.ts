import react from '@vitejs/plugin-react';
import { defaultClientConditions } from 'vite';
import { defineConfig } from 'vitest/config';

// Dev-only proxy: the browser talks to same-origin /api, Vite forwards it to the local API.
const apiProxyTarget = process.env.RIFTROOM_API_PROXY_TARGET ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  resolve: {
    // Workspace packages are consumed from source (see ADR-0002, @riftroom/source condition).
    conditions: ['@riftroom/source', ...defaultClientConditions],
  },
  server: {
    proxy: {
      '/api': { target: apiProxyTarget, changeOrigin: false },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
