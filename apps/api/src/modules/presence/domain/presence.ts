/*
 * Presence (Stage 7.4, PRODUCT SOC-4, ARCHITECTURE §5: `presence` — online/offline by connections, Redis only).
 *
 * An account is online while it holds at least one authenticated socket on any API instance. It becomes offline only
 * after a grace period without any (OFFLINE_GRACE), so a page reload — the socket closes and a new one opens a moment
 * later, possibly on another instance — is never seen as offline-then-online. A connection of an instance that died
 * without telling anybody expires with its lease (renewed by heartbeats) and then counts as closed.
 */
export interface PresencePolicy {
  /** How long an account stays online after its last socket closed. */
  readonly offlineGraceMs: number;
  /** How long a connection counts without a heartbeat from its instance. */
  readonly leaseMs: number;
  /** How often an instance renews the leases of its own connections. */
  readonly heartbeatMs: number;
  /** How often an instance looks for accounts whose grace or lease ran out. */
  readonly sweepMs: number;
}

export const DEFAULT_PRESENCE_POLICY: PresencePolicy = Object.freeze({
  offlineGraceMs: 10_000,
  leaseMs: 90_000,
  heartbeatMs: 30_000,
  sweepMs: 2_000,
});

/** One socket as presence counts it. */
export interface PresenceConnection {
  readonly userId: string;
  readonly connectionId: string;
}

export type PresenceStatus = 'online' | 'offline';

/** A change of an account's status, at room time (ms). */
export interface PresenceChange {
  readonly userId: string;
  readonly status: PresenceStatus;
  readonly at: number;
}
