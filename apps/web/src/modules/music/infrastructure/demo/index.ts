// Demo adapters of the Music module — imported only by app/composition/adapters.demo.ts and the
// module's own contract tests (rule F9a); present only in the demo build (F9c).
export { createDemoMusicApi } from './demo-music-api';
export { createFakePlaybackEngine, fakePlaybackEngineLifecycle, type FakePlaybackEngine } from './fake-playback-engine';
