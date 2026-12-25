// Public API of the Playback module (PROJECT_STRUCTURE §2.1). The factory (playback.module.ts) and the drivers
// (infrastructure/**) are wired by the composition root alone (rules F3b, F6, F8).
export type { PlaybackControlPort, PlaybackControlState, QueueStart } from './application/ports/playback-control.port';
export type { SoundPort, SoundState } from './application/ports/sound.port';
export type { SoundProcessor } from './application/ports/sound-processor.port';
export type { DriverFactories, PlaybackDriver } from './application/ports/playback-driver.port';
export type { PlaybackResolver } from './application/ports/playback-resolver.port';
export type { LocalQueue, QueueEntry } from './domain/local-queue';
export type { PlaybackPhase } from './domain/playback-machine';
export { BAND_LIMIT_DB, BAND_STEP_DB, EQUALIZER_BANDS_HZ, SOUND_EFFECTS, SOUND_PRESETS, type SoundEffect, type SoundPreset } from './domain/sound';
export { PlaybackError, type PlaybackErrorCode } from './domain/playback-error';
