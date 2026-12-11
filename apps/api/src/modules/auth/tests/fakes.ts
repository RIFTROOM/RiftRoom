import { randomUUIDv7 } from 'node:crypto';
import type { Clock } from '../../../shared/clock.js';
import { isWithinLifetime, type Session } from '../domain/session.js';
import type { CredentialRepository, StoredCredential } from '../application/ports/credential-repository.port.js';
import type { CachedSession, SessionCache, SessionCacheLookup } from '../application/ports/session-cache.port.js';
import type { SessionSockets } from '../application/ports/session-sockets.port.js';
import type { NewSession, SessionRepository } from '../application/ports/session-repository.port.js';
import {
  AccountEmailTakenError,
  AccountFieldInvalidError,
  AccountHandleTakenError,
  type AccountProfile,
  type AccountStanding,
  type AccountSummary,
  type NewAccount,
  type UserDirectory,
} from '../application/ports/user-directory.port.js';
import type { EmailTokenRepository, EmailTokenUse, IssuedEmailToken, NewEmailToken } from '../application/ports/email-token-repository.port.js';
import type { RateLimit, RateLimitDecision, RateLimiter } from '../application/ports/rate-limiter.port.js';
import type { VerificationMail, VerificationMailer } from '../application/ports/verification-mailer.port.js';
import type { PasswordChangedMail, PasswordResetLinkMail, PasswordResetMailer } from '../application/ports/password-reset-mailer.port.js';
import { emailTokenExpiry, type EmailTokenPurpose } from '../domain/email-token.js';
import type { UnitOfWork } from '../../../shared/unit-of-work.js';

/*
 * Test doubles of the `auth` ports (ARCHITECTURE §8: in-memory adapters, fake clock). Test code only — never
 * bound in auth.module.ts. The in-memory repositories and cache pass the same contract suites as the real
 * adapters (tests/*.contract.ts).
 */

/** A clock that moves only when told to. */
export class FakeClock implements Clock {
  constructor(private current = new Date('2026-12-04T10:00:00.000Z')) {}

  now(): Date {
    return new Date(this.current);
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

interface FakeAccount {
  readonly email: string;
  readonly handle: string;
  readonly displayName: string;
  standing: Exclude<AccountStanding, 'unknown'>;
  verifiedAt: Date | null;
}

/**
 * UserDirectory over a map. Its own simple rules stand in for the `users` module's (lower-case trimmed e-mail with
 * one @; handle of 3–30 lower-case letters, digits and `_`; display name of 2–40 characters) — enough for the
 * use cases; the real rules are tested in `users` and through the real adapter in the integration tests.
 */
export class FakeUserDirectory implements UserDirectory {
  readonly standings = new Map<string, AccountStanding>();
  readonly accounts = new Map<string, FakeAccount>();
  /** Set to make every call reject, like an unreachable database. */
  failing = false;

  /** A new user id with the given standing (no e-mail or handle — Stage 6.2 tests). */
  add(standing: AccountStanding = 'active'): string {
    const id = randomUUIDv7();
    this.standings.set(id, standing);
    return id;
  }

  standingOf(userId: string): Promise<AccountStanding> {
    return Promise.resolve(this.accounts.get(userId)?.standing ?? this.standings.get(userId) ?? 'unknown');
  }

  normalizeNewAccount({ email, handle, displayName }: NewAccount): NewAccount {
    const canonical = this.canonicalEmail(email);
    if (canonical === null) throw new AccountFieldInvalidError('email');
    const canonicalHandle = canonicalHandleOf(handle);
    if (canonicalHandle === null) throw new AccountFieldInvalidError('handle');
    const name = displayName.trim();
    if ([...name].length < 2 || [...name].length > 40) throw new AccountFieldInvalidError('displayName');
    return { email: canonical, handle: canonicalHandle, displayName: name };
  }

  canonicalEmail(email: string): string | null {
    const canonical = email.trim().toLowerCase();
    return /^[^\s@,;<>]+@[^\s@,;<>]+$/.test(canonical) ? canonical : null;
  }

  isHandleAvailable(handle: string): Promise<boolean> {
    const canonical = canonicalHandleOf(handle);
    if (canonical === null) return Promise.reject(new AccountFieldInvalidError('handle'));
    return this.call(() => ![...this.accounts.values()].some((account) => account.handle === canonical));
  }

  createAccount(account: NewAccount): Promise<string> {
    return this.call(() => {
      const { email, handle, displayName } = this.normalizeNewAccount(account);
      const existing = [...this.accounts.values()];
      if (existing.some((other) => other.email === email)) throw new AccountEmailTakenError();
      if (existing.some((other) => other.handle === handle)) throw new AccountHandleTakenError();
      const id = randomUUIDv7();
      this.accounts.set(id, { email, handle, displayName, standing: 'active', verifiedAt: null });
      return id;
    });
  }

  findByEmail(email: string): Promise<AccountSummary | null> {
    return this.call(() => {
      const canonical = this.canonicalEmail(email);
      const found = [...this.accounts.entries()].find(([, account]) => account.email === canonical);
      return found === undefined
        ? null
        : { id: found[0], email: found[1].email, standing: found[1].standing, emailVerified: found[1].verifiedAt !== null };
    });
  }

  findProfile(userId: string): Promise<AccountProfile | null> {
    return this.call(() => {
      const account = this.accounts.get(userId);
      return account === undefined ? null : { handle: account.handle, displayName: account.displayName };
    });
  }

  findById(userId: string): Promise<AccountSummary | null> {
    return this.call(() => {
      const account = this.accounts.get(userId);
      return account === undefined ? null : { id: userId, email: account.email, standing: account.standing, emailVerified: account.verifiedAt !== null };
    });
  }

  markEmailVerified(userId: string, at: Date): Promise<void> {
    return this.call(() => {
      const account = this.accounts.get(userId);
      if (account !== undefined && account.verifiedAt === null) account.verifiedAt = at;
    });
  }

  /** Test set-up and checks: the stored account of an e-mail address. */
  accountOf(email: string): (FakeAccount & { readonly id: string }) | undefined {
    const found = [...this.accounts.entries()].find(([, account]) => account.email === email);
    return found === undefined ? undefined : { id: found[0], ...found[1] };
  }

  private call<T>(work: () => T): Promise<T> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    try {
      return Promise.resolve(work());
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error('failed'));
    }
  }
}

function canonicalHandleOf(handle: string): string | null {
  const canonical = handle.trim().toLowerCase();
  return /^[a-z][a-z0-9_]{2,29}$/.test(canonical) ? canonical : null;
}

type StoredEmailToken = NewEmailToken & IssuedEmailToken & { usedAt: Date | null; supersededAt: Date | null };

/**
 * In-memory EmailTokenRepository; passes tests/email-token-repository.contract.ts. `clock` stands in for the store's
 * clock (PostgreSQL's in the real adapter) — the one source of token times. JavaScript runs one call at a time, so
 * the lock itself is a no-op; `onLock` lets a test act at the moment a unit of work holds it (a verification that
 * committed while a resend waited, say).
 */
export class InMemoryEmailTokenRepository implements EmailTokenRepository {
  readonly rows = new Map<string, StoredEmailToken>();
  failing = false;
  /** Called on every `lock` (and so on every `issue` and `consume` of a known token). */
  onLock: ((userId: string, purpose: EmailTokenPurpose) => void | Promise<void>) | undefined;

  constructor(private readonly clock: Clock = new FakeClock()) {}

  async lock(userId: string, purpose: EmailTokenPurpose): Promise<void> {
    if (this.failing) throw new Error('database unreachable');
    await this.onLock?.(userId, purpose);
  }

  async issue(token: NewEmailToken): Promise<IssuedEmailToken> {
    await this.lock(token.userId, token.purpose);
    if ([...this.rows.values()].some((row) => row.tokenHash === token.tokenHash)) throw new Error('duplicate token hash');
    const mine = [...this.rows.values()].filter((row) => row.userId === token.userId && row.purpose === token.purpose);
    // Never earlier than the newest token of the user and purpose — as PrismaEmailTokenRepository.
    const createdAt = new Date(Math.max(this.clock.now().getTime(), ...mine.map((row) => row.createdAt.getTime())));
    const expiresAt = emailTokenExpiry(createdAt, token.purpose);
    for (const row of mine) if (row.usedAt === null && row.supersededAt === null) row.supersededAt = createdAt;
    this.rows.set(token.id, { ...token, createdAt, expiresAt, usedAt: null, supersededAt: null });
    return { createdAt, expiresAt };
  }

  async consume(tokenHash: string, purpose: EmailTokenPurpose): Promise<EmailTokenUse> {
    if (this.failing) throw new Error('database unreachable');
    const row = [...this.rows.values()].find((candidate) => candidate.tokenHash === tokenHash);
    if (row === undefined || row.purpose !== purpose) return { kind: 'invalid' };
    await this.lock(row.userId, purpose);
    if (row.usedAt !== null) return { kind: 'already-used', userId: row.userId };
    const now = this.clock.now();
    if (row.supersededAt !== null || row.expiresAt.getTime() <= now.getTime()) return { kind: 'invalid' };
    row.usedAt = new Date(Math.max(now.getTime(), row.createdAt.getTime()));
    return { kind: 'consumed', userId: row.userId, at: row.usedAt };
  }

  ownerOfLive(tokenHash: string, purpose: EmailTokenPurpose): Promise<string | null> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    const now = this.clock.now().getTime();
    const row = [...this.rows.values()].find((candidate) => candidate.tokenHash === tokenHash && candidate.purpose === purpose);
    const live = row !== undefined && row.usedAt === null && row.supersededAt === null && row.expiresAt.getTime() > now;
    return Promise.resolve(live ? row.userId : null);
  }

  /** Test set-up: makes the user's tokens `ms` older (negative: newer, as if written by a clock running ahead). */
  age(userId: string, ms: number): void {
    const shift = (date: Date | null) => (date === null ? null : new Date(date.getTime() - ms));
    for (const row of this.rows.values()) {
      if (row.userId !== userId) continue;
      Object.assign(row, { createdAt: shift(row.createdAt), expiresAt: shift(row.expiresAt), usedAt: shift(row.usedAt), supersededAt: shift(row.supersededAt) });
    }
  }

  /** Test checks: the live (unused, not superseded) tokens of a user. */
  liveOf(userId: string): StoredEmailToken[] {
    return [...this.rows.values()].filter((row) => row.userId === userId && row.usedAt === null && row.supersededAt === null);
  }
}

/** In-memory fixed-window RateLimiter on a FakeClock; records the subjects it saw. */
export class InMemoryRateLimiter implements RateLimiter {
  private readonly windows = new Map<string, { count: number; endsAt: number }>();
  readonly subjects: string[] = [];
  failing = false;

  constructor(private readonly clock: Clock) {}

  hit({ bucket, limit, windowSeconds }: RateLimit, subject: string): Promise<RateLimitDecision> {
    if (this.failing) return Promise.reject(new Error('redis unreachable'));
    this.subjects.push(subject);
    const key = `${bucket}|${subject}`;
    const now = this.clock.now().getTime();
    const current = this.windows.get(key);
    const window = current === undefined || current.endsAt <= now ? { count: 0, endsAt: now + windowSeconds * 1000 } : current;
    window.count += 1;
    this.windows.set(key, window);
    return Promise.resolve(window.count <= limit ? { allowed: true } : { allowed: false, retryAfterSeconds: Math.ceil((window.endsAt - now) / 1000) });
  }
}

/** Records the mails handed over. */
export class RecordingMailer implements VerificationMailer {
  readonly sent: VerificationMail[] = [];

  send(mail: VerificationMail): void {
    this.sent.push(mail);
  }
}

/** Records what password reset would send; nothing is delivered. */
export class RecordingPasswordResetMailer implements PasswordResetMailer {
  readonly links: PasswordResetLinkMail[] = [];
  readonly notices: PasswordChangedMail[] = [];

  sendResetLink(mail: PasswordResetLinkMail): void {
    this.links.push(mail);
  }

  sendPasswordChanged(mail: PasswordChangedMail): void {
    this.notices.push(mail);
  }
}

/** Runs the work as it is (the in-memory adapters have no transactions); counts the units of work. */
export class FakeUnitOfWork implements UnitOfWork {
  runs = 0;

  run<T>(work: () => Promise<T>): Promise<T> {
    this.runs += 1;
    return work();
  }
}

/** In-memory CredentialRepository; passes tests/credential-repository.contract.ts. `onLockVersion` lets a test act there. */
export class InMemoryCredentialRepository implements CredentialRepository {
  readonly hashes = new Map<string, string>();
  readonly versions = new Map<string, number>();
  /** Set to make every call reject, like an unreachable database. */
  failing = false;
  /** Called at the start of `lockVersion` (a reset that commits while a sign-in waits for the row, say). */
  onLockVersion: ((userId: string) => void | Promise<void>) | undefined;

  save(userId: string, passwordHash: string): Promise<void> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    this.versions.set(userId, (this.versions.get(userId) ?? 0) + 1);
    this.hashes.set(userId, passwordHash);
    return Promise.resolve();
  }

  find(userId: string): Promise<StoredCredential | null> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    const passwordHash = this.hashes.get(userId);
    return Promise.resolve(passwordHash === undefined ? null : { passwordHash, version: this.versions.get(userId) ?? 1 });
  }

  rehash(userId: string, previousHash: string, newHash: string): Promise<boolean> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    if (this.hashes.get(userId) !== previousHash) return Promise.resolve(false);
    this.hashes.set(userId, newHash);
    return Promise.resolve(true);
  }

  async lockVersion(userId: string): Promise<number | null> {
    if (this.failing) throw new Error('database unreachable');
    await this.onLockVersion?.(userId);
    return this.hashes.has(userId) ? (this.versions.get(userId) ?? 1) : null;
  }
}

export class InMemorySessionRepository implements SessionRepository {
  readonly rows = new Map<string, Session>();
  /** Set to make every call reject, like an unreachable database. */
  failing = false;

  add(session: NewSession): Promise<void> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    if ([...this.rows.values()].some(({ tokenHash }) => tokenHash === session.tokenHash)) return Promise.reject(new Error('duplicate token hash'));
    if (this.rows.has(session.id)) return Promise.reject(new Error('duplicate session id'));
    this.rows.set(session.id, { ...session, revokedAt: null });
    return Promise.resolve();
  }

  findByTokenHash(tokenHash: string): Promise<Session | null> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    return Promise.resolve([...this.rows.values()].find((row) => row.tokenHash === tokenHash) ?? null);
  }

  findUnrevokedByUser(userId: string): Promise<Session[]> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    return Promise.resolve(
      [...this.rows.values()]
        .filter((row) => row.userId === userId && row.revokedAt === null)
        .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    );
  }

  touch(id: string, now: Date): Promise<Session | null> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    const row = this.rows.get(id);
    if (row === undefined || row.revokedAt !== null || row.expiresAt.getTime() <= now.getTime()) return Promise.resolve(null);
    const touched = { ...row, lastSeenAt: now };
    this.rows.set(id, touched);
    return Promise.resolve(touched);
  }

  findActiveByUser(userId: string, now: Date, { first, limit }: { readonly first?: string; readonly limit: number }): Promise<Session[]> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    const active = [...this.rows.values()]
      .filter((row) => row.userId === userId && row.revokedAt === null && isWithinLifetime(row, now))
      .toSorted((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime() || b.id.localeCompare(a.id));
    const head = active.filter(({ id }) => id === first);
    return Promise.resolve([...head, ...active.filter(({ id }) => id !== first)].slice(0, Math.max(0, limit)));
  }

  markRevoked(userId: string, ids: readonly string[], now: Date): Promise<number> {
    if (this.failing) return Promise.reject(new Error('database unreachable'));
    let count = 0;
    for (const id of ids) {
      const row = this.rows.get(id);
      if (row === undefined || row.userId !== userId || row.revokedAt !== null) continue;
      this.rows.set(id, { ...row, revokedAt: now });
      count += 1;
    }
    return Promise.resolve(count);
  }
}

type Stored = { readonly value: CachedSession | 'revoked'; readonly ttlSeconds: number };

/** In-memory SessionCache. TTLs are recorded, not enforced (tests read them); `failing` simulates an outage. */
export class InMemorySessionCache implements SessionCache {
  readonly entries = new Map<string, Stored>();
  failing = false;

  get(tokenHash: string): Promise<SessionCacheLookup> {
    if (this.failing) return Promise.reject(new Error('cache unreachable'));
    const stored = this.entries.get(tokenHash);
    if (stored === undefined) return Promise.resolve({ kind: 'miss' });
    return Promise.resolve(stored.value === 'revoked' ? { kind: 'revoked' } : { kind: 'session', session: stored.value });
  }

  fillIfAbsent(tokenHash: string, session: CachedSession, ttlSeconds: number): Promise<void> {
    if (this.failing) return Promise.reject(new Error('cache unreachable'));
    if (!this.entries.has(tokenHash)) this.entries.set(tokenHash, { value: session, ttlSeconds });
    return Promise.resolve();
  }

  markRevoked(tokenHashes: readonly string[], ttlSeconds: number): Promise<void> {
    if (this.failing) return Promise.reject(new Error('cache unreachable'));
    for (const hash of tokenHashes) this.entries.set(hash, { value: 'revoked', ttlSeconds });
    return Promise.resolve();
  }

  /** Test set-up only: an entry as a stale or foreign writer could have left it. */
  put(tokenHash: string, session: CachedSession): void {
    this.entries.set(tokenHash, { value: session, ttlSeconds: 300 });
  }

  /** Test set-up only: the entry disappears (its TTL ran out). */
  expire(tokenHash: string): void {
    this.entries.delete(tokenHash);
  }
}

/** Records which sessions' sockets were disconnected (Stage 7.5); `failing` simulates an unreachable realtime layer. */
export class RecordingSessionSockets implements SessionSockets {
  readonly disconnected: string[][] = [];
  failing = false;

  disconnect(sessionIds: readonly string[]): Promise<void> {
    if (this.failing) return Promise.reject(new Error('realtime unavailable'));
    this.disconnected.push([...sessionIds]);
    return Promise.resolve();
  }
}
