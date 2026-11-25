import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/react-vite';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, mergeConfig } from 'vite';

/**
 * npm `install-strategy=linked` isolates node_modules: Storybook core lives in node_modules/.store and
 * cannot see packages declared by this workspace. Framework and addons are therefore passed as absolute
 * paths resolved from here (the pattern Storybook documents for pnpm / isolated installs).
 */
const getAbsolutePath = (name: string) => dirname(fileURLToPath(import.meta.resolve(`${name}/package.json`)));

const config: StorybookConfig = {
  stories: ['../src/foundations/**/*.mdx', '../src/**/*.stories.@(ts|tsx)'],
  addons: [
    getAbsolutePath('@storybook/addon-docs'),
    getAbsolutePath('@storybook/addon-a11y'),
    getAbsolutePath('@storybook/addon-vitest'),
  ],
  framework: { name: getAbsolutePath('@storybook/react-vite'), options: {} },
  core: { disableTelemetry: true },
  // Same pipeline as apps/web: React, Tailwind 4 and @riftroom/* sources through package exports.
  viteFinal: (viteConfig) =>
    mergeConfig(viteConfig, {
      plugins: [react(), tailwindcss()],
      resolve: {
        conditions: ['@riftroom/source', ...defaultClientConditions],
        // One React for the whole graph. Also required because tunnel-rat (via @react-three/drei)
        // imports react without declaring it, which an isolated (linked) install cannot resolve.
        dedupe: ['react', 'react-dom'],
      },
    }),
};

export default config;
