// VIOLATION: two clients in one composition file.
import { createRealtimeClient } from '../../platform/realtime/realtime-client';
export const a = createRealtimeClient({ socket: null });
export const b = createRealtimeClient({ socket: null });
