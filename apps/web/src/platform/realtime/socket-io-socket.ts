import { REALTIME_PATH } from '@riftroom/contracts';
import { io } from 'socket.io-client';
import type { RealtimeSocket } from './realtime-socket';

export interface SocketIoSocketOptions {
  /** Empty: this origin (`/ws` through the Vite proxy in development; same origin in a deployment). */
  readonly url?: string;
}

/**
 * RealtimeSocket over socket.io-client: `/ws`, transport `websocket` only (no long-polling), the session cookie of this
 * origin. Socket.IO's own reconnection is OFF — RealtimeClient owns the policy (backoff with jitter, a refused session
 * is not retried) — and nothing connects until RealtimeClient asks.
 */
export function createSocketIoSocket({ url = '' }: SocketIoSocketOptions = {}): RealtimeSocket {
  const socket = io(url, { path: REALTIME_PATH, transports: ['websocket'], autoConnect: false, reconnection: false, withCredentials: true, timeout: 10_000 });
  return {
    connect: () => void socket.connect(),
    disconnect: () => void socket.disconnect(),
    onConnect: (listener) => void socket.on('connect', listener),
    onDisconnect: (listener) => void socket.on('disconnect', (reason) => listener(reason)),
    onConnectError: (listener) =>
      void socket.on('connect_error', (error: Error & { data?: { code?: unknown } }) => listener(typeof error.data?.code === 'string' ? error.data.code : undefined)),
    onEvent: (listener) => void socket.onAny((name: string, payload: unknown) => listener(name, payload)),
    request: (name, payload, timeoutMs) => socket.timeout(timeoutMs).emitWithAck(name, payload),
    dispose: () => {
      socket.removeAllListeners();
      socket.offAny();
      socket.disconnect();
    },
  };
}
