// Demo adapters of the Playback module — imported only by app/composition/adapters.demo.ts and the module's own tests
// (rule F9a); present only in the demo build (F9c).
export { createDemoResolver, DEMO_PROVIDER } from './demo-resolver';
export { createSilentDriver, silentDriverLifecycle } from './silent-driver';
