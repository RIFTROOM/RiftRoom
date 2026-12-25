import { createDemoAdapters, type DemoAdapterOptions } from '../../app/composition/adapters.demo';
import { createSilentDriver } from './silent-driver';
import { DEMO_LIKED, DEMO_RECENT, DEMO_START, demoTracks } from './tracks';

export { silentDriverLifecycle } from './silent-driver';

/**
 * The demo adapters for tests without a browser: the fixture tracks, and a clock in place of the sound. `ticking: false` —
 * the time stands still while it "plays" (tests that compare positions).
 */
export function createTestAdapters({ ticking = true, ...options }: DemoAdapterOptions & { readonly ticking?: boolean } = {}) {
  return createDemoAdapters({
    music: { load: async () => demoTracks(), liked: DEMO_LIKED, recent: DEMO_RECENT },
    sound: { drivers: { 'local-audio': () => createSilentDriver({ ticking }) } },
    open: DEMO_START,
    ...options,
  });
}
