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
 * token or a secret — the session credential (an HttpOnly cookie for an account) is not visible to JS.
 */
export interface AuthUser {
  readonly id: UserId;
  readonly displayName: string;
  /** The public handle, without "@" (an account: from the server; the demo: derived from the address). */
  readonly handle: string;
  /** The demo profile's address. An account's session state carries no e-mail address: null. */
  readonly email: Email | null;
  /** One or two letters for the avatar ("Тарас Шевченко" → "ТШ"). */
  readonly initials: string;
  readonly emailVerified: boolean;
}

/**
 * How the session was made: `demo` — the local demo profile of this tab (MVP.md; nothing leaves the
 * browser); `account` — a real account through the API (Stage 6.7, local opt-in only).
 */
export type SessionKind = 'demo' | 'account';

export interface AuthSession {
  readonly user: AuthUser;
  readonly kind: SessionKind;
  /** ISO-8601; null for an account — the server keeps the session and decides its lifetime. */
  readonly startedAt: string | null;
  /** ISO-8601; after it the session is not restored. Null for an account (the server ends it: idle or absolute). */
  readonly expiresAt: string | null;
}

/**
 * Where the app stands — for an account always as the server says (GET /api/auth/session), never guessed:
 * - `restoring` — on start, until the session is read (nothing is decided yet, so no Guest flash);
 * - `guest` — no session;
 * - `unverified` — an account session whose e-mail address is not verified: only sign-out and a new
 *   verification mail are open to it;
 * - `authenticated` — signed in;
 * - `unavailable` — the session could not be read (the API answered 503 or was unreachable). Not a guest:
 *   nothing is decided, the user can retry.
 */
export type AuthStatus = 'restoring' | 'guest' | 'unverified' | 'authenticated' | 'unavailable';

/** "Олена Коваль" → "ОК"; one word → its first letter (as the user sees letters, not code units). */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0]?.toLocaleUpperCase('uk') ?? '')
    .join('');
}

/** "Olena.K+test@example.com" → "olena_k_test": a display handle for a demo profile (it has no real one). */
export function handleFromEmail(email: string): string {
  const local = (email.split('@')[0] ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return local === '' ? 'user' : local;
}

export function createAuthUser(raw: { id: string; displayName: string; email: string; emailVerified: boolean }): Result<AuthUser, 'invalid-user'> {
  const id = userId(raw.id);
  const displayName = parseDisplayName(raw.displayName);
  const email = parseEmail(raw.email);
  if (!id.ok || !displayName.ok || !email.ok) return fail('invalid-user');
  return ok({
    id: id.value,
    displayName: displayName.value,
    handle: handleFromEmail(email.value),
    email: email.value,
    initials: initialsOf(displayName.value),
    emailVerified: raw.emailVerified,
  });
}

const ACCOUNT_HANDLE = /^[a-z0-9_]{1,64}$/;
const DISPLAY_NAME_LIMIT = 200;

/**
 * The user of an account session from the server's public profile (id, handle, display name). The server's rules
 * decided them; here only the shape is checked (no client policy can refuse a name the server accepted).
 */
export function createAccountUser(raw: { id: string; handle: string; displayName: string }): Result<AuthUser, 'invalid-user'> {
  const id = userId(raw.id);
  const displayName = raw.displayName.trim();
  if (!id.ok || !ACCOUNT_HANDLE.test(raw.handle) || displayName === '' || [...displayName].length > DISPLAY_NAME_LIMIT) return fail('invalid-user');
  return ok({ id: id.value, displayName, handle: raw.handle, email: null, initials: initialsOf(displayName) || raw.handle[0]!.toUpperCase(), emailVerified: true });
}

/** A session with client-side times (the demo). */
export type TimedSession = AuthSession & { readonly startedAt: string; readonly expiresAt: string };

export function createSession(user: AuthUser, kind: SessionKind, startedAt: Date, lifetimeMs: number): TimedSession {
  return { user, kind, startedAt: startedAt.toISOString(), expiresAt: new Date(startedAt.getTime() + lifetimeMs).toISOString() };
}

/** An account session as the server reported it: no client-side times (the server owns its lifetime). */
export function createAccountSession(user: AuthUser): AuthSession {
  return { user, kind: 'account', startedAt: null, expiresAt: null };
}

/** A session without a client-side expiry (an account) never expires here: the server says when it ended. */
export function isExpired(session: Pick<AuthSession, 'expiresAt'>, now: Date): boolean {
  if (session.expiresAt === null) return false;
  const expiresAt = Date.parse(session.expiresAt);
  return Number.isNaN(expiresAt) || expiresAt <= now.getTime();
}
