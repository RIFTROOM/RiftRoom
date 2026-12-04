import type { Plugin } from 'vite';

/**
 * Rule F9c (docs/PROJECT_STRUCTURE.md §3.3): demo adapters (`modules/<m>/infrastructure/demo/**`)
 * exist only in the demo build (`vite build --mode demo` or `VITE_APP_MODE=demo`). Any other production build that pulls one in
 * fails — the check runs on what the bundler actually loads, not on a naming convention.
 */
const DEMO_ADAPTER = /\/modules\/[^/]+\/infrastructure\/demo\//;

export function isDemoAdapterModule(id: string): boolean {
  return DEMO_ADAPTER.test(id.replaceAll('\\', '/'));
}

export function forbidDemoAdapters(): Plugin {
  let demoBuild = false;
  return {
    name: 'riftroom:forbid-demo-adapters',
    apply: 'build',
    configResolved(config) {
      demoBuild = config.mode === 'demo' || config.env.VITE_APP_MODE === 'demo';
    },
    load(id) {
      if (!demoBuild && isDemoAdapterModule(id)) {
        this.error(`F9: demo adapter in a non-demo production build: ${id}. Demo adapters are wired only by app/composition/adapters.demo.ts in the demo build (vite build --mode demo).`);
      }
      return null;
    },
  };
}
