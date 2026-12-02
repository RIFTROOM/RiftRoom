import { createDemoChatApi } from '../../modules/chat/infrastructure/demo';
import { createDemoMusicApi, createFakePlaybackEngine, type FakePlaybackEngine } from '../../modules/music/infrastructure/demo';
import { createDemoFeed, createDemoFriendsActivity } from '../../modules/social/infrastructure/demo';
import type { AppAdapters } from './adapters';

export { fakePlaybackEngineLifecycle, type FakePlaybackEngine } from '../../modules/music/infrastructure/demo';

/** The demo set, typed so tests can observe the demo playback session (identity, listeners). */
export interface DemoAdapters extends AppAdapters {
  readonly playbackSession: FakePlaybackEngine;
}

/**
 * The demo adapters — the only file outside the modules that may import `infrastructure/demo`
 * (rule F9a). The production build accepts it only in demo mode, `vite build --mode demo` (F9c).
 * In memory, nothing is sent anywhere, not realtime, nothing is audible.
 */
export function createDemoAdapters(): DemoAdapters {
  const playbackSession = createFakePlaybackEngine();
  return {
    chatApi: createDemoChatApi(),
    musicApi: createDemoMusicApi(),
    feedApi: createDemoFeed(),
    friendsApi: createDemoFriendsActivity(),
    playbackSession,
    dispose: () => playbackSession.dispose(),
  };
}
