// Public API of the Playback module (PROJECT_STRUCTURE §2.1). The factory (playback.module.ts) and the drivers
// (infrastructure/**) are wired by the composition root alone (rules F3b, F6, F8).
export type { PlaybackControlPort, PlaybackControlState } from './application/ports/playback-control.port';
export type { DriverFactories, PlaybackDriver } from './application/ports/playback-driver.port';
export type { PlaybackResolver } from './application/ports/playback-resolver.port';
export type { LocalQueue, QueueEntry } from './domain/local-queue';
export type { PlaybackPhase } from './domain/playback-machine';
export { PlaybackError, type PlaybackErrorCode } from './domain/playback-error';
