import { parseDisplayName, parseEmail, type Email } from './credentials';
import { fail, ok, type Result } from './result';

declare const userIdBrand: unique symbol;
export type UserId = string & { readonly [userIdBrand]: true };

const USER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function userId(raw: string): Result<UserId, 'invalid-user-id'> {
  return USER_ID_PATTERN.test(raw) ? ok(raw as UserId) : fail('invalid-user-id');
}

/**
 * The signed-in person as the web app knows them: public profile data only. Never a password, a
 * token or a secret — the session credential (later: an HttpOnly cookie) is not visible to JS.
 */
export interface AuthUser {
  readonly id: UserId;
  readonly displayName: string;
  readonly email: Email;
  /** One or two letters for the avatar ("Тарас Шевченко" → "ТШ"). */
  readonly initials: string;
  readonly emailVerified: boolean;
}

/**
 * How the session was made: `demo` — the local demo profile of this tab (MVP.md; nothing leaves the
 * browser); `account` — a real account through the backend (Stage 6; not implemented yet).
 */
export type SessionKind = 'demo' | 'account';

export interface AuthSession {
  readonly user: AuthUser;
  readonly kind: SessionKind;
  /** ISO-8601. */
  readonly startedAt: string;
  /** ISO-8601; after it the session is not restored. */
  readonly expiresAt: string;
}

/**
 * Where the app stands: `restoring` — on start, until the previous session is checked (nothing is
 * decided yet, so no Guest flash); then `guest` or `authenticated`.
 */
export type AuthStatus = 'restoring' | 'guest' | 'authenticated';

/** "Олена Коваль" → "ОК"; one word → its first letter (as the user sees letters, not code units). */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0]?.toLocaleUpperCase('uk') ?? '')
    .join('');
}

export function createAuthUser(raw: { id: string; displayName: string; email: string; emailVerified: boolean }): Result<AuthUser, 'invalid-user'> {
  const id = userId(raw.id);
  const displayName = parseDisplayName(raw.displayName);
  const email = parseEmail(raw.email);
  if (!id.ok || !displayName.ok || !email.ok) return fail('invalid-user');
  return ok({ id: id.value, displayName: displayName.value, email: email.value, initials: initialsOf(displayName.value), emailVerified: raw.emailVerified });
}

export function createSession(user: AuthUser, kind: SessionKind, startedAt: Date, lifetimeMs: number): AuthSession {
  return { user, kind, startedAt: startedAt.toISOString(), expiresAt: new Date(startedAt.getTime() + lifetimeMs).toISOString() };
}

export function isExpired(session: Pick<AuthSession, 'expiresAt'>, now: Date): boolean {
  const expiresAt = Date.parse(session.expiresAt);
  return Number.isNaN(expiresAt) || expiresAt <= now.getTime();
}
