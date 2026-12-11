/*
 * SessionSockets — the realtime side of a revocation (Stage 7.5, SECURITY §2): the open sockets of ended sessions are
 * disconnected, on every API instance. Implemented over platform/realtime (infrastructure/realtime).
 */
export interface SessionSockets {
  /**
   * Disconnects every socket of these sessions. Best effort by contract: the revocation itself is already durable when
   * this runs, and a socket that missed it is caught by the next handshake or the periodic session recheck.
   */
  disconnect(sessionIds: readonly string[]): Promise<void>;
}

/** Nest injection token of the SessionSockets port. */
export const SESSION_SOCKETS = Symbol('SessionSockets');
