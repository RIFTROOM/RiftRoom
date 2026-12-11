// VIOLATION: a screen opening its own connection.
import { createRealtimeClient } from '../../../platform/realtime/realtime-client';
export const socket = createRealtimeClient({ socket: null });
