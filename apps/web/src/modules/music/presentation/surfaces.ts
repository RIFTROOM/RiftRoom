// One lazy entry for both Music views: the Workspace loads them in a single request, together with
// its own view (no chunk waterfall — Stage 4 PR C).
export { MusicPlayer } from './MusicPlayer';
export { MusicSurface } from './MusicSurface';
