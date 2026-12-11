// ALLOWED: the composition root creates the one client (and mentions createRealtimeClient() in a comment).
import { createRealtimeClient } from '../../platform/realtime/realtime-client';
export const realtime = createRealtimeClient({ socket: null });
export const message = 'createServerClock() is wired below';
