import type { Email } from '../../domain/credentials';
import type { FieldErrors, LoginInput, PasswordResetInput, PasswordResetLinkInput, RegistrationInput, VerificationInput } from '../../domain/forms';
import type { Result } from '../../domain/result';
import type { AuthSession } from '../../domain/session';

/** Cancellation of a call in flight: an aborted call rejects with a DOMException named "AbortError". */
export interface AuthCallOptions {
  readonly signal?: AbortSignal;
}

/**
 * How a confirmation reaches the user. The port says it honestly, so the screens need no `if (demo)`:
 * `email` — a real adapter asked the server to send a letter to this address (whether one is sent is the
 * server's neutral secret); `demo` — nothing was sent anywhere, the code exists only in this tab and the
 * screen shows it (MVP.md).
 */
export type CodeDelivery = { readonly channel: 'email'; readonly destination: Email } | { readonly channel: 'demo'; readonly code: string };

/** The server refused fields of a form (an account: a taken handle, a too common password…). */
export interface FieldRejection {
  readonly fields: FieldErrors;
}

/** What a sign-in, or a read of the session, found: signed in, or an account session waiting for its e-mail. */
export type SignedIn = { readonly kind: 'authenticated'; readonly session: AuthSession } | { readonly kind: 'verification-required' };

/** What is left of the previous session when the app starts (or when it is read again). */
export type RestoredSession =
  | { readonly kind: 'none' }
  | { readonly kind: 'restored'; readonly session: AuthSession }
  /** An account session whose e-mail address is not verified (the server said so). */
  | { readonly kind: 'verification-required' }
  /** There was one, but it is over: discarded. */
  | { readonly kind: 'expired' }
  /** What was stored is not a valid session (tampered, another version): discarded. */
  | { readonly kind: 'invalid' };

/** One of the caller's sessions (an account): no IP address, location, token or raw User-Agent. */
export interface SessionListItem {
  readonly id: string;
  readonly current: boolean;
  /** ISO-8601. */
  readonly createdAt: string;
  /** ISO-8601 (the server updates it at most every 10 minutes). */
  readonly lastSeenAt: string;
  readonly device: { readonly kind: string; readonly os: string; readonly browser: string };
}

export interface SessionListing {
  readonly sessions: readonly SessionListItem[];
  /** The account has more sessions than one answer holds. */
  readonly truncated: boolean;
}

/**
 * A call that needs a signed-in, verified session found none: the server answered 401 (signed out elsewhere,
 * revoked from another device, expired). The use cases end the local session with a notice — never retry.
 */
export class SessionEndedError extends Error {
  constructor() {
    super('The session has ended.');
    this.name = 'SessionEndedError';
  }
}

/** The caller's sessions (an account; the demo has only the one in this tab). Rejects with SessionEndedError on 401. */
export interface SessionManagementPort {
  list(options?: AuthCallOptions): Promise<SessionListing>;
  /** Ends another session of the caller; the current one ends through `logout` only. Idempotent. */
  revoke(sessionId: string, options?: AuthCallOptions): Promise<void>;
  /** Ends every other session; the current one stays. Returns how many ended. */
  revokeOthers(options?: AuthCallOptions): Promise<number>;
}

/**
 * The Auth module's only way out (hexagonal port). Two adapters, never mixed in one app:
 * - `demo` (`infrastructure/demo`) — a local demo profile, no server, no passwords kept (MVP.md);
 *   confirmation by a code shown on screen;
 * - `account` (`infrastructure/http`) — the API over same-origin `/api` with an HttpOnly session cookie
 *   (Stage 6.7, local opt-in only); the state of the session is always read from the server; confirmation by
 *   the link in the e-mail (`confirmEmail`, `resetPasswordWithLink`).
 *
 * Expected refusals are results; only the unexpected rejects (network, 5xx, bugs, cancellation) — a rejection
 * is never a "no session". Inputs are already validated by the domain (`domain/forms.ts`). Implementations
 * must never persist, log or put into a URL the password, a token or a code they receive.
 */
export interface AuthApiPort {
  readonly mode: 'demo' | 'account';
  /** Account in local development: letters never leave this machine, and this is where they can be read. */
  readonly localMailbox?: string | undefined;
  /** On start and on refresh: the session as it stands (demo: this tab's sessionStorage; account: `GET /api/auth/session`). */
  restoreSession(options?: AuthCallOptions): Promise<RestoredSession>;
  login(input: LoginInput, options?: AuthCallOptions): Promise<Result<SignedIn, 'invalid-credentials' | 'rate-limited'>>;
  /** Creates an unverified registration and delivers its confirmation. No session yet. An account answers neutrally. */
  register(input: RegistrationInput, options?: AuthCallOptions): Promise<Result<CodeDelivery, 'email-taken' | 'rate-limited' | FieldRejection>>;
  /** Demo: confirms the registration with its code and signs the new user in. */
  verify(input: VerificationInput, options?: AuthCallOptions): Promise<Result<AuthSession, 'invalid-code' | 'code-expired' | 'no-pending-verification'>>;
  /** Always the same answer, whether or not the address has an account (no enumeration). */
  requestPasswordReset(email: Email, options?: AuthCallOptions): Promise<Result<CodeDelivery, 'rate-limited'>>;
  /** Demo: a new password with the code of the reset in progress. */
  resetPassword(input: PasswordResetInput, options?: AuthCallOptions): Promise<Result<null, 'invalid-code' | 'code-expired' | 'no-pending-reset'>>;
  /** Ends the session where it is kept. Idempotent. Rejects when it could not (then the session is NOT over). */
  logout(): Promise<void>;
  /** Optional capability — the demo only ("Увійти в деморежим"); without it the screens do not show the action (MVP.md §4.7). */
  readonly startDemoSession?: (options?: AuthCallOptions) => Promise<AuthSession>;
  /** Account: confirms the e-mail address with the token from the link. Signs nobody in — the session is read again after it. */
  readonly confirmEmail?: (token: string, options?: AuthCallOptions) => Promise<Result<null, 'invalid-link' | 'rate-limited'>>;
  /** Account: asks for the verification mail again — the same answer whatever the address. */
  readonly resendVerification?: (email: Email, options?: AuthCallOptions) => Promise<Result<CodeDelivery, 'rate-limited'>>;
  /** Account: a new password with the token from the reset link. Ends every session of the account; signs nobody in. */
  readonly resetPasswordWithLink?: (input: PasswordResetLinkInput, options?: AuthCallOptions) => Promise<Result<null, 'invalid-link' | 'rate-limited' | FieldRejection>>;
  /** Account: the caller's sessions. */
  readonly sessions?: SessionManagementPort;
}

/**
 * Something that may have changed the session outside this tab's own calls: another tab signed in or out, or
 * this tab came back to the foreground. The use cases then read the session from the server again. Carries no
 * data — nothing about the session crosses tabs except "look again".
 */
export interface AuthSignalsPort {
  /** Tells the other tabs to look again (after this tab signed in or out, verified, reset or ended sessions). */
  publish(): void;
  subscribe(listener: () => void): () => void;
}
