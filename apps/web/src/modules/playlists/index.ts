/*
 * Playlists of the listener (ROADMAP Stage 11.1–11.2). Music shows them on its own page and says what it needs of them
 * (PlaylistLibraryPort, modules/music); this module is where they come from: `infrastructure/http` — the API,
 * `infrastructure/demo` — the demo. Both are wired by the composition root alone (rules F3b, F9).
 */
export type { PlaylistLibraryPort } from '../music';
