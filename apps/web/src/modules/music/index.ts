// Public API of the Music module (PROJECT_STRUCTURE §2.1). The factory (music.module.ts) and the
// adapters (infrastructure/**) are wired by the composition root alone (rules F3b, F9).
export type { MusicQueue, QueueItem, QueueItemId } from './domain/queue';
export type { Track, TrackId } from './domain/track';
export type { MusicApiPort } from './application/ports/music-api.port';
export { MusicSignedOutError, type LibraryPage, type LibraryTrack, type MusicLibraryPort } from './application/ports/music-library.port';
export type { PlaybackSessionPort, PlaybackState, PlaybackStatus } from './application/ports/playback-session.port';
export type { MusicModuleApi } from './application/music-api';
export type { MusicState } from './application/state/music-store';
export type { MusicSurfaceProps } from './presentation/MusicSurface';
export { MusicProvider } from './presentation/MusicProvider';

/** Both views (surface + mobile mini player) are one lazy chunk, loaded with the Workspace view. */
export const loadMusicSurfaces = () => import('./presentation/surfaces');
