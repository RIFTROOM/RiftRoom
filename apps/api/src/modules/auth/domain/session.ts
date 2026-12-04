/*
 * Server-side sessions (SECURITY §2). Plain TypeScript (L1, L2): the lifetime rules, shared by the database
 * path and the cache path of validation, so that both decide the same way.
 */

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Sliding expiry: a session ends after 30 days without activity. */
export const SESSION_IDLE_TIMEOUT_MS = 30 * DAY_MS;
/** Absolute expiry: a session never lives longer than 90 days (S-1), however active. */
export const SESSION_ABSOLUTE_LIFETIME_MS = 90 * DAY_MS;
/** `last_seen_at` is written at most this often per session. */
export const SESSION_TOUCH_INTERVAL_MS = 10 * MINUTE_MS;

/** Longest a validated session may be served from the cache (SECURITY §2: TTL ≤ 5 min). */
export const SESSION_CACHE_MAX_TTL_SECONDS = 5 * 60;
/**
 * How long a revocation mark stays in the cache. Not shorter than SESSION_CACHE_MAX_TTL_SECONDS: any validation
 * that read the session from the database before it was revoked has long finished writing (or given up)
 * by then — see SESSION_CACHE_FILL_DEADLINE_MS.
 */
export const SESSION_REVOCATION_MARK_TTL_SECONDS = SESSION_CACHE_MAX_TTL_SECONDS;
/**
 * A validation caches what it read from the database only if it got that far within this time. A validation
 * stalled for longer (a frozen process, a slow database) does not cache its possibly outdated read: by then a
 * revocation mark it should respect may already have expired.
 */
export const SESSION_CACHE_FILL_DEADLINE_MS = 2_000;

/** The user agent is stored for the session list (AUTH-6), cut to this many characters. */
export const USER_AGENT_MAX_LENGTH = 512;

/** What a decision about a session's lifetime needs; both a database row and a cache entry have it. */
export interface SessionLifetime {
  readonly lastSeenAt: Date;
  readonly expiresAt: Date;
}

/** A stored session (auth.sessions). The token is never part of it — only its hash. */
export interface Session extends SessionLifetime {
  readonly id: string;
  readonly userId: string;
  readonly tokenHash: string;
  readonly createdAt: Date;
  readonly revokedAt: Date | null;
  readonly ip: string | null;
  readonly userAgent: string | null;
}

/** When the session ends if nothing happens: the earlier of the idle and the absolute expiry. */
export function sessionEndsAt({ lastSeenAt, expiresAt }: SessionLifetime): Date {
  return new Date(Math.min(lastSeenAt.getTime() + SESSION_IDLE_TIMEOUT_MS, expiresAt.getTime()));
}

/** Not expired at `now` (idle or absolute). Revocation is checked separately: a cache entry has no revokedAt. */
export function isWithinLifetime(session: SessionLifetime, now: Date): boolean {
  return now.getTime() < sessionEndsAt(session).getTime();
}

/** Whether `last_seen_at` is old enough to be written again. */
export function isTouchDue({ lastSeenAt }: SessionLifetime, now: Date): boolean {
  return now.getTime() - lastSeenAt.getTime() >= SESSION_TOUCH_INTERVAL_MS;
}

/**
 * How long a validated session may stay in the cache: at most SESSION_CACHE_MAX_TTL_SECONDS and never beyond
 * the session's end, so an expired session is never served from the cache. 0 — do not cache.
 */
export function cacheTtlSeconds(session: SessionLifetime, now: Date): number {
  const remaining = Math.floor((sessionEndsAt(session).getTime() - now.getTime()) / 1_000);
  return Math.max(0, Math.min(SESSION_CACHE_MAX_TTL_SECONDS, remaining));
}

/** A user agent fit for storage: cut to USER_AGENT_MAX_LENGTH characters; empty means unknown. */
export function storableUserAgent(userAgent: string | null | undefined): string | null {
  if (userAgent === undefined || userAgent === null) return null;
  const trimmed = [...userAgent.trim()].slice(0, USER_AGENT_MAX_LENGTH).join('');
  return trimmed === '' ? null : trimmed;
}

/** The user may not get a session: unknown or suspended. Says nothing about which. */
export class SessionNotAllowedError extends Error {
  readonly code = 'AUTH_SESSION_NOT_ALLOWED';

  constructor() {
    super('A session cannot be created for this user');
    this.name = 'SessionNotAllowedError';
  }
}

/** The user has no account to attach credentials to. */
export class UnknownUserError extends Error {
  readonly code = 'AUTH_UNKNOWN_USER';

  constructor() {
    super('Unknown user');
    this.name = 'UnknownUserError';
  }
}
