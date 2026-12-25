// Public API of the Music module (PROJECT_STRUCTURE §2.1). The factory (music.module.ts) and the
// adapters (infrastructure/**) are wired by the composition root alone (rules F3b, F9).
export type { MusicQueue, QueueItem, QueueItemId } from './domain/queue';
export type { Lyrics, LyricsLine } from './domain/lyrics';
export { createTrack, type Track, type TrackId, type TrackInput } from './domain/track';
export { MusicSignedOutError, type LibraryCallOptions, type LibraryPage, type LibraryTrack, type MusicLibraryPort } from './application/ports/music-library.port';
export { PlaylistLimitReachedError, type PlaylistDetails, type PlaylistLibraryPort, type PlaylistSummary } from './application/ports/playlist-library.port';
export type { MusicModuleApi } from './application/music-api';
export type { MusicState } from './application/state/music-store';
export type { MusicSurfaceProps } from './presentation/MusicSurface';
export { MusicProvider } from './presentation/MusicProvider';
export { MusicBackdrop } from './presentation/MusicBackdrop';

/** Every view of Music (the page, the player) is one lazy chunk, loaded with the Workspace view. */
export const loadMusicSurfaces = () => import('./presentation/surfaces');
