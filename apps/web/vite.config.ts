import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defaultClientConditions } from 'vite';
import { defineConfig } from 'vitest/config';
import { forbidDemoAdapters } from './tooling/forbid-demo-adapters';
import { localMusic } from './tooling/local-music';

// Dev-only proxy: the browser talks to same-origin /api and /ws (Socket.IO over WebSocket, Stage 7), Vite forwards
// both to the local API. The Origin header is passed on unchanged, so the API's allowlist still decides.
// Follows RIFTROOM_API_PORT (not the generic PORT) so it always matches apps/api.
const apiProxyTarget =
  process.env.RIFTROOM_API_PROXY_TARGET ?? `http://localhost:${process.env.RIFTROOM_API_PORT ?? '3000'}`;

// The songs of the demo: a folder of this computer, ignored by Git (docs/implementation/LOCAL_MUSIC.md).
const localMusicDirectory = process.env.RIFTROOM_LOCAL_MUSIC_DIR ?? fileURLToPath(new URL('../../.local/music', import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss(), forbidDemoAdapters(), localMusic(localMusicDirectory)],
  resolve: {
    // Workspace packages are consumed from source (see ADR-0002, @riftroom/source condition).
    conditions: ['@riftroom/source', ...defaultClientConditions],
    // A single React instance even when workspace packages (e.g. @riftroom/ui) are linked from source.
    dedupe: ['react', 'react-dom'],
  },
  server: {
    proxy: {
      '/api': { target: apiProxyTarget, changeOrigin: false },
      '/ws': { target: apiProxyTarget, changeOrigin: false, ws: true },
    },
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}', 'tooling/**/*.test.ts'],
    setupFiles: ['./src/test/setup.ts'],
    // Above the wait of testing-library (src/test/setup.ts), so a missing element is reported as that, not as a timeout.
    testTimeout: 15_000,
  },
});
