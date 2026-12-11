/**
 * One underlying connection as RealtimeClient needs it — implemented over socket.io-client (socket-io-socket.ts) and by
 * a fake in tests. The client creates exactly one per tab and reuses it for every (re)connection.
 */
export interface RealtimeSocket {
  /** Opens a new connection (the socket is closed when this is called). */
  connect(): void;
  /** Closes the connection; no automatic reconnection follows (the client decides). */
  disconnect(): void;
  onConnect(listener: () => void): void;
  /** `reason`: Socket.IO's — `io server disconnect` when the server ended it, `io client disconnect` after disconnect(). */
  onDisconnect(listener: (reason: string) => void): void;
  /** A refused or failed connection attempt; `code` is the server's handshake code if it sent one. */
  onConnectError(listener: (code: string | undefined) => void): void;
  /** Every server event. */
  onEvent(listener: (name: string, payload: unknown) => void): void;
  /** Sends a command and resolves with the server's ack; rejects after `timeoutMs` or if the connection drops. */
  request(name: string, payload: unknown, timeoutMs: number): Promise<unknown>;
  /** Frees the socket for good. */
  dispose(): void;
}
