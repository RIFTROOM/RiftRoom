/*
 * Public API of the `music` module (B1, B2).
 *
 * - MusicHttpModule — the endpoints (Stage 8); imported by AppModule only with RIFTROOM_AUTH_HTTP=enabled.
 * - MusicImportModule, MusicImportCommand — the import command of RIFTROOM's own audio library (src/music-import.ts).
 * - MusicModule, MUSIC_FACADE, MusicFacade — the catalogue for other modules: getTracks for `playlists`. getCapabilities
 *   and resolvePlayback come with rooms (Stage 12).
 */
export { MUSIC_FACADE, type MusicFacade } from './application/facade/music.facade.js';
export { MusicModule } from './music.module.js';
export { MusicHttpModule } from './music-http.module.js';
export { MusicImportModule } from './music-import.module.js';
export { MusicImportCommand } from './inbound/cli/music-import.command.js';
