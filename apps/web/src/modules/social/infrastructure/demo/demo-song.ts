/** A track of the app's own library, as the demo posts and friends mention it. */
export interface DemoSong {
  readonly title: string;
  readonly artist: string;
  readonly coverUrl?: string;
  readonly durationMs: number | null;
}
