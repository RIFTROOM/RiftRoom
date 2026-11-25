import { fileURLToPath } from 'node:url';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Stories run as tests in a real browser (Vitest browser mode + Playwright).
// The browser is the locally installed Google Chrome (`channel: 'chrome'`, preinstalled on
// GitHub ubuntu runners), so no Playwright browser download is needed.
// On CI there is no GPU: SwiftShader provides software WebGL for the 3D smoke test.
//
// Stories run with prefers-reduced-motion: reduce. In test mode Storybook pauses CSS animations after
// each play function (animation-play-state: paused), and the pause leaks into the next story of the same
// file, so exit animations of Radix overlays never finish and never unmount. With reduced motion the
// overlays have no keyframes at all (packages/ui globals.css), which makes tests deterministic AND
// verifies the reduced-motion path. Normal motion is reviewed visually in Storybook.
const chromeArgs = process.env.CI ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [];

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        plugins: [storybookTest({ configDir: fileURLToPath(new URL('./.storybook', import.meta.url)) })],
        test: {
          name: 'storybook',
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({
              launchOptions: { channel: 'chrome', args: chromeArgs },
              contextOptions: { reducedMotion: 'reduce' },
            }),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
