// ALLOWED (B7): platform/realtime owns the Socket.IO server and its Redis adapter.
import { createAdapter } from '@socket.io/redis-adapter';
import { Server } from 'socket.io';
export const realtime = { Server, createAdapter };
