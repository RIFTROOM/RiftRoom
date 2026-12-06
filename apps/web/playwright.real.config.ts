import { defineConfig } from '@playwright/test';

// Stage 6.7 — the real auth scenario: the web app in `vite` development with the local-API opt-in
// (VITE_RIFTROOM_AUTH_HTTP=enabled), same-origin /api through the Vite proxy to a running API with
// RIFTROOM_AUTH_HTTP=enabled, PostgreSQL, Redis and Mailpit. It needs that stack (the GitHub workflow
// web-auth-e2e.yml starts it in throw-away containers); it is not part of `npm run test:e2e` (the demo build).
// System Chrome, one worker, no retries; nothing visual is recorded.
const port = Number(process.env.RIFTROOM_E2E_WEB_PORT ?? '5174');
const apiPort = process.env.RIFTROOM_API_PORT ?? '3000';
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e-real',
  fullyParallel: false,
  forbidOnly: ci,
  retries: 0,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: ci ? [['list'], ['github']] : 'list',
  outputDir: 'node_modules/.e2e-real-results',
  use: {
    baseURL: `http://localhost:${port}`,
    channel: 'chrome',
    screenshot: 'off',
    video: 'off',
    trace: 'off',
    viewport: { width: 1440, height: 900 },
    launchOptions: { args: ci ? ['--disable-gpu'] : [] },
  },
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort --host localhost`,
    port,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      VITE_RIFTROOM_AUTH_HTTP: 'enabled',
      RIFTROOM_API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`,
    },
  },
});
