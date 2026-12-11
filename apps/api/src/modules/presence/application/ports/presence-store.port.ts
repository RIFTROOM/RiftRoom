import type { PresenceConnection } from '../../domain/presence.js';

/** A lease: valid from `now` (room time, ms) until `leaseUntil`; after the last one, `graceMs` before offline. */
export interface PresenceLease {
  readonly now: number;
  readonly leaseUntil: number;
  readonly graceMs: number;
}

/**
 * Where presence lives (Redis). Every operation is atomic per account, and safe when several API instances run it at
 * once: of two instances that see the same account go offline, exactly one is told so.
 */
export interface PresenceStore {
  /**
   * Registers (or renews) a connection with this lease. Resolves true if this made the account online — it was
   * offline, not merely within its grace period.
   */
  connect(connection: PresenceConnection, lease: PresenceLease): Promise<boolean>;
  /** Renews several connections; resolves to the accounts this made online again (see connect). */
  renew(connections: readonly PresenceConnection[], lease: PresenceLease): Promise<readonly string[]>;
  /** Removes a connection; with none left, the account goes offline at `now + graceMs` unless it connects again. */
  disconnect(connection: PresenceConnection, now: number, graceMs: number): Promise<void>;
  /** Settles accounts whose grace or lease ran out by `now` (at most `limit`); resolves to those that went offline. */
  sweep(now: number, limit: number, graceMs: number): Promise<readonly string[]>;
  /** Which of these accounts are online (including those within their grace period). */
  onlineAmong(userIds: readonly string[]): Promise<ReadonlySet<string>>;
}

export const PRESENCE_STORE = Symbol('PresenceStore');
