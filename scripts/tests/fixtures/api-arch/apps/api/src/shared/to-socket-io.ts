// VIOLATION api-redis-client-only-in-platform-or-adapters (B7): the shared kernel stays free of the Socket.IO server.
import { Server } from 'socket.io';
export const server = Server;
