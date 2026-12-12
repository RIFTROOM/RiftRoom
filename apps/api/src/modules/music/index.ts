/*
 * Public API of the `music` module (B1, B2).
 *
 * - MusicHttpModule — the endpoints (Stage 8); imported by AppModule only with RIFTROOM_AUTH_HTTP=enabled.
 * - MusicImportModule, MusicImportCommand — the import command of RIFTROOM's own audio library (src/music-import.ts).
 *
 * MusicFacade (getTracks, getCapabilities, resolvePlayback for other modules) comes with its first consumer:
 * playlists (Stage 11) and rooms (Stage 12).
 */
export { MusicHttpModule } from './music-http.module.js';
export { MusicImportModule } from './music-import.module.js';
export { MusicImportCommand } from './inbound/cli/music-import.command.js';
