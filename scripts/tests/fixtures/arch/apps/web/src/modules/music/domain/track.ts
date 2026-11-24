// VIOLATION no-circular (G7): track.ts <-> queue.ts.
import { emptyQueue } from './queue';
export const firstTrack = () => emptyQueue();
