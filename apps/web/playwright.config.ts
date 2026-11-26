import { defineConfig } from '@playwright/test';

// End-to-end tests of the built web app (vite preview of the production build).
// The browser is the locally installed Google Chrome (`channel: 'chrome'`) — no browser download,
// same as the Storybook tests. Nothing visual is recorded: no screenshots, videos or traces.
const port = 4173;
const ci = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: ci,
  retries: 0,
  workers: ci ? 2 : undefined,
  reporter: ci ? [['list'], ['github']] : 'list',
  // Kept inside node_modules (ignored); with recording off it only holds Playwright's bookkeeping.
  outputDir: 'node_modules/.e2e-results',
  use: {
    baseURL: `http://localhost:${port}`,
    channel: 'chrome',
    screenshot: 'off',
    video: 'off',
    trace: 'off',
    // On CI there is no GPU. E2E runs Chrome the way a GPU-less machine really runs it: software
    // compositing and no WebGL (Chrome no longer falls back to SwiftShader WebGL by itself). Forcing
    // SwiftShader here made every frame CPU-emulated GPU work (clicks waited 2–25 s for "stable"
    // frames) — an environment no user has. The 3D Rift is covered by the Storybook WebGL tests.
    launchOptions: { args: ci ? ['--disable-gpu'] : [] },
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } }, testIgnore: /mobile\.spec\.ts/ },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, testMatch: /mobile\.spec\.ts/ },
  ],
  webServer: {
    command: `npm run preview -- --port ${port} --strictPort`,
    port,
    reuseExistingServer: !ci,
    timeout: 60_000,
  },
});
