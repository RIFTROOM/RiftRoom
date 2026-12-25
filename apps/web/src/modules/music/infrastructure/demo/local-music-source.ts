import type { DemoTrack } from './demo-music-library';

/**
 * The songs of the local folder, from the Vite dev or preview server (tooling/local-music.ts, the same shape). A build
 * served by anything else has no such address: its library is empty. The library validates every song.
 */
export async function loadLocalMusic(fetch: (url: string) => Promise<Response> = (url) => globalThis.fetch(url)): Promise<readonly DemoTrack[]> {
  const response = await fetch('/local-music/library.json');
  if (!response.ok || !response.headers.get('content-type')?.includes('json')) return [];
  return ((await response.json()) as { songs: readonly DemoTrack[] }).songs;
}
