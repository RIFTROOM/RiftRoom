import type { Email } from '../../domain/credentials';
import type { LoginInput, PasswordResetInput, RegistrationInput, VerificationInput } from '../../domain/forms';
import type { Result } from '../../domain/result';
import type { AuthSession } from '../../domain/session';

/** Cancellation of a call in flight: an aborted call rejects with a DOMException named "AbortError". */
export interface AuthCallOptions {
  readonly signal?: AbortSignal;
}

/**
 * How a confirmation code reaches the user. The port says it honestly, so the screens need no
 * `if (demo)`: `email` — a real adapter sent a letter to this address (Stage 6); `demo` — nothing was
 * sent anywhere, the code exists only in this tab and the screen shows it (MVP.md).
 */
export type CodeDelivery = { readonly channel: 'email'; readonly destination: Email } | { readonly channel: 'demo'; readonly code: string };

/** What is left of the previous session when the app starts. */
export type RestoredSession =
  | { readonly kind: 'none' }
  | { readonly kind: 'restored'; readonly session: AuthSession }
  /** There was one, but it is over: discarded. */
  | { readonly kind: 'expired' }
  /** What was stored is not a valid session (tampered, another version): discarded. */
  | { readonly kind: 'invalid' };

/**
 * The Auth module's only way out (hexagonal port). Today: the demo adapter (`infrastructure/demo`) —
 * a local demo profile, no server, no passwords kept (MVP.md). Later: an HTTP adapter over the API
 * with an HttpOnly session cookie (ARCHITECTURE §6, Stage 6). Both pass the same contract tests
 * (`tests/auth-api.contract.ts`), so swapping them changes nothing above this port.
 *
 * Expected refusals are results; only the unexpected rejects (network, bugs, cancellation).
 * Inputs are already validated by the domain (`domain/forms.ts`). Implementations must never
 * persist, log or put into a URL the password they receive.
 */
export interface AuthApiPort {
  /** On start: the session that survives a reload (demo: this tab's sessionStorage; HTTP: `GET /auth/session`). */
  restoreSession(): Promise<RestoredSession>;
  login(input: LoginInput, options?: AuthCallOptions): Promise<Result<AuthSession, 'invalid-credentials'>>;
  /** Creates an unverified registration and delivers a confirmation code. No session yet. */
  register(input: RegistrationInput, options?: AuthCallOptions): Promise<Result<CodeDelivery, 'email-taken'>>;
  /** Confirms the registration with its code and signs the new user in. */
  verify(input: VerificationInput, options?: AuthCallOptions): Promise<Result<AuthSession, 'invalid-code' | 'code-expired' | 'no-pending-verification'>>;
  /** Always the same answer, whether or not the address has an account (no enumeration). */
  requestPasswordReset(email: Email, options?: AuthCallOptions): Promise<CodeDelivery>;
  resetPassword(input: PasswordResetInput, options?: AuthCallOptions): Promise<Result<null, 'invalid-code' | 'code-expired' | 'no-pending-reset'>>;
  /** Ends the session where it is kept. Idempotent. */
  logout(): Promise<void>;
  /**
   * Optional capability: a session without credentials. Only the demo adapter has it ("Увійти в
   * деморежим"); without it the screens do not show the action at all (MVP.md §4.7).
   */
  readonly startDemoSession?: (options?: AuthCallOptions) => Promise<AuthSession>;
}
