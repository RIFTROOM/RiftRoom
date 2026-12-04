import { describe, expect, it } from 'vitest';
import {
  SESSION_ABSOLUTE_LIFETIME_MS,
  SESSION_CACHE_MAX_TTL_SECONDS,
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_REVOCATION_MARK_TTL_SECONDS,
  SESSION_TOUCH_INTERVAL_MS,
  USER_AGENT_MAX_LENGTH,
  cacheTtlSeconds,
  isTouchDue,
  isWithinLifetime,
  sessionEndsAt,
  storableUserAgent,
} from '../domain/session.js';

const T0 = new Date('2026-12-04T10:00:00.000Z');
const at = (ms: number) => new Date(T0.getTime() + ms);
const DAY = 86_400_000;
const fresh = { lastSeenAt: T0, expiresAt: at(SESSION_ABSOLUTE_LIFETIME_MS) };

describe('session lifetime (SECURITY §2)', () => {
  it('uses the documented numbers: 30 days idle, 90 days absolute, touch every 10 minutes, cache ≤ 5 minutes', () => {
    expect(SESSION_IDLE_TIMEOUT_MS).toBe(30 * DAY);
    expect(SESSION_ABSOLUTE_LIFETIME_MS).toBe(90 * DAY);
    expect(SESSION_TOUCH_INTERVAL_MS).toBe(10 * 60_000);
    expect(SESSION_CACHE_MAX_TTL_SECONDS).toBe(300);
    expect(SESSION_REVOCATION_MARK_TTL_SECONDS).toBeGreaterThanOrEqual(SESSION_CACHE_MAX_TTL_SECONDS);
  });

  it('ends 30 days after the last activity', () => {
    expect(sessionEndsAt(fresh)).toEqual(at(30 * DAY));
    expect(isWithinLifetime(fresh, at(30 * DAY - 1))).toBe(true);
    expect(isWithinLifetime(fresh, at(30 * DAY))).toBe(false);
  });

  it('ends at the absolute expiry however recent the activity', () => {
    const active = { lastSeenAt: at(89 * DAY), expiresAt: at(90 * DAY) };
    expect(sessionEndsAt(active)).toEqual(at(90 * DAY));
    expect(isWithinLifetime(active, at(90 * DAY - 1))).toBe(true);
    expect(isWithinLifetime(active, at(90 * DAY))).toBe(false);
  });

  it('touch is due only after 10 minutes', () => {
    expect(isTouchDue(fresh, at(SESSION_TOUCH_INTERVAL_MS - 1))).toBe(false);
    expect(isTouchDue(fresh, at(SESSION_TOUCH_INTERVAL_MS))).toBe(true);
  });

  it('a cache entry lives at most 5 minutes and never past the end of the session', () => {
    expect(cacheTtlSeconds(fresh, T0)).toBe(300);
    expect(cacheTtlSeconds(fresh, at(30 * DAY - 61_500))).toBe(61);
    expect(cacheTtlSeconds(fresh, at(30 * DAY - 500))).toBe(0);
    expect(cacheTtlSeconds(fresh, at(31 * DAY))).toBe(0);
  });

  it('stores a user agent cut to 512 characters, and nothing for an empty one', () => {
    expect(storableUserAgent('  Firefox/150  ')).toBe('Firefox/150');
    expect([...storableUserAgent('ї'.repeat(USER_AGENT_MAX_LENGTH + 10))!]).toHaveLength(USER_AGENT_MAX_LENGTH);
    expect(storableUserAgent('   ')).toBeNull();
    expect(storableUserAgent(undefined)).toBeNull();
    expect(storableUserAgent(null)).toBeNull();
  });
});
