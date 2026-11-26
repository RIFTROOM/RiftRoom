// VIOLATION web-no-deep-module-imports (F1): deep import into another module (rooms may use music — F2 — but only via index.ts).
import type { Track } from '../../music/application/tracks';
// Allowed: the other module's public index.ts.
import type { Track as PublicTrack } from '../../music/index';
export type Joined = [Track, PublicTrack];
