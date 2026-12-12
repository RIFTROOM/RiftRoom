// ALLOWED: tests create their own.
import { createRealtimeClient } from '../../../platform/realtime/realtime-client';
export const client = createRealtimeClient({ socket: null });
