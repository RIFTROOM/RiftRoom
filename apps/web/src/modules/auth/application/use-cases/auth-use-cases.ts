import type { AuthErrorCode, AuthNotice } from '../../domain/errors';
import {
  validateLogin,
  validateNewPassword,
  validatePasswordReset,
  validateRegistration,
  validateResetRequest,
  validateVerification,
  type FieldErrors,
} from '../../domain/forms';
import { fail, ok, type Result } from '../../domain/result';
import { isExpired, type AuthSession, type AuthUser } from '../../domain/session';
import { SessionEndedError, type AuthApiPort, type AuthSignalsPort, type FieldRejection, type RestoredSession, type SessionListing } from '../ports/auth-api.port';
import type { AuthOperation, AuthState, AuthStore } from '../state/auth-store';

/** Why a form was refused: its fields (shown under each one) or the operation (one form message). */
export type AuthFormError = { readonly fields: FieldErrors } | { readonly code: AuthErrorCode };
export type AuthOutcome = Result<null, AuthFormError>;

/** Timers are injectable so tests can expire a session without waiting hours. */
export interface AuthTimers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface AuthUseCaseDeps {
  readonly api: AuthApiPort;
  readonly store: AuthStore;
  readonly now?: () => Date;
  readonly timers?: AuthTimers;
  /** Other tabs and coming back to the tab: read the session again (an account). */
  readonly signals?: AuthSignalsPort;
}

const SYSTEM_TIMERS: AuthTimers = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>),
};

// setTimeout fires immediately for delays above 2^31-1 ms (~24.8 days).
const MAX_TIMER_MS = 2_147_483_647;

const SIGNED_OUT = { status: 'guest', session: null, verification: null, passwordReset: null } as const satisfies Partial<AuthState>;

const isAbortError = (error: unknown) => typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
const isRejection = (error: unknown): error is FieldRejection => typeof error === 'object' && error !== null && 'fields' in error;

const invalid = (fields: FieldErrors): AuthOutcome => fail({ fields });
const outcome = (result: Result<unknown, AuthErrorCode | FieldRejection>): AuthOutcome => {
  if (result.ok) return ok(null);
  return isRejection(result.error) ? fail({ fields: result.error.fields }) : fail({ code: result.error });
};

/** The same user (an account's session read again): keep the object, so nothing re-renders for nothing. */
function sameUser(a: AuthUser, b: AuthUser): boolean {
  return a.id === b.id && a.handle === b.handle && a.displayName === b.displayName && a.email === b.email;
}

/**
 * Auth use cases — the AuthApiPort and the store only (no React, no router, no browser storage).
 *
 * Concurrency: one operation at a time. A second submit while one runs is refused with `busy`
 * (the forms are disabled anyway). `logout` and `dispose` cancel the running one: its late answer is
 * dropped, so a sign-in that completes after "Вийти" never brings the session back. Screens cancel
 * their own operation when they unmount (`cancelPending`). Every change of who is signed in bumps an
 * epoch: a refresh or a session-list answer that started before it is dropped when it lands.
 *
 * The session of an account is the server's: restore, refresh and the guards take `guest` / `unverified` /
 * `authenticated` only from `restoreSession` (GET /api/auth/session). A failure to read it is `unavailable`,
 * never `guest`.
 */
export function createAuthUseCases({ api, store, now = () => new Date(), timers = SYSTEM_TIMERS, signals }: AuthUseCaseDeps) {
  let disposed = false;
  let current: AbortController | null = null;
  let expiryTimer: unknown = null;
  let epoch = 0;
  let refreshing: Promise<void> | null = null;

  function clearExpiry(): void {
    if (expiryTimer !== null) timers.clearTimeout(expiryTimer);
    expiryTimer = null;
  }

  /** The session ends on its own at `expiresAt` (a long-open tab does not keep a stale session). An account has none: the server decides. */
  function scheduleExpiry(session: AuthSession): void {
    clearExpiry();
    if (session.expiresAt === null) return;
    const remaining = Date.parse(session.expiresAt) - now().getTime();
    expiryTimer = timers.setTimeout(
      () => {
        expiryTimer = null;
        if (disposed || store.getState().session !== session) return;
        // Remaining > the timer's maximum: check again later instead of firing early.
        if (!isExpired(session, now())) return scheduleExpiry(session);
        endSession('session-expired');
      },
      Math.min(Math.max(remaining, 0), MAX_TIMER_MS),
    );
  }

  function setState(partial: Partial<AuthState>): void {
    const before = store.getState();
    if ('status' in partial || 'session' in partial) {
      if (partial.status !== before.status || partial.session !== before.session) epoch += 1;
    }
    store.setState(partial);
  }

  function endSession(notice: AuthNotice): void {
    clearExpiry();
    setState({ ...SIGNED_OUT, notice });
    api.logout().catch(() => {
      // The local session is already gone (the server said so, or it expired); a failed clean-up changes nothing here.
    });
  }

  function signedIn(session: AuthSession): Partial<AuthState> {
    const previous = store.getState().session;
    const kept = previous && previous.kind === session.kind && sameUser(previous.user, session.user) && previous.expiresAt === session.expiresAt ? previous : session;
    scheduleExpiry(kept);
    return { status: 'authenticated', session: kept, verification: null, passwordReset: null, lastEmail: null, notice: null };
  }

  function unverified(): Partial<AuthState> {
    clearExpiry();
    return { status: 'unverified', session: null, passwordReset: null, notice: null };
  }

  /** A session read from where it is kept → the state. `ended` — a session this tab had is gone (said once). */
  function applyRestored(restored: RestoredSession): Partial<AuthState> {
    const before = store.getState().status;
    const hadSession = before === 'authenticated' || before === 'unverified';
    if (restored.kind === 'restored') {
      if (!isExpired(restored.session, now())) return signedIn(restored.session);
      // The adapter should not have returned it; clean it up where it is kept anyway.
      api.logout().catch(() => {});
      clearExpiry();
      return { ...SIGNED_OUT, notice: 'session-expired' };
    }
    if (restored.kind === 'verification-required') return unverified();
    clearExpiry();
    if (restored.kind === 'expired') return { ...SIGNED_OUT, notice: 'session-expired' };
    if (restored.kind === 'invalid') return { ...SIGNED_OUT, notice: 'session-invalid' };
    return hadSession ? { ...SIGNED_OUT, notice: 'session-ended' } : { ...SIGNED_OUT };
  }

  /**
   * Runs one operation: refuses a second one (`busy`), exposes it as `operation` while it runs,
   * applies its result in ONE store update, and drops it if it was cancelled meanwhile.
   */
  async function run<T, E extends AuthErrorCode | FieldRejection>(
    operation: AuthOperation,
    task: (signal: AbortSignal) => Promise<Result<T, E>>,
    onSuccess: (value: T) => Partial<AuthState>,
  ): Promise<Result<T, E | 'busy' | 'cancelled' | 'unavailable'>> {
    if (disposed) return fail('cancelled');
    if (current) return fail('busy');
    const controller = new AbortController();
    current = controller;
    store.setState({ operation, notice: null });
    let result: Result<T, E | 'cancelled' | 'unavailable'>;
    try {
      result = await task(controller.signal);
    } catch (error) {
      result = fail(isAbortError(error) || controller.signal.aborted ? 'cancelled' : 'unavailable');
    }
    // Cancelled (logout, dispose, the screen left): whoever cancelled owns the state now.
    if (disposed || current !== controller || controller.signal.aborted) return fail('cancelled');
    current = null;
    setState(result.ok ? { ...onSuccess(result.value), operation: null } : { operation: null });
    return result;
  }

  /** On start (and "Спробувати ще раз"): read the session; a failure is `unavailable`, not a guest. */
  async function restoreSession(): Promise<void> {
    const result = await run('restore', async (signal) => ok(await api.restoreSession({ signal })), applyRestored);
    if (!result.ok && result.error === 'unavailable') {
      clearExpiry();
      setState({ status: 'unavailable', session: null, verification: null, passwordReset: null });
    }
  }

  /**
   * Reads the session again without disturbing the user (another tab, the tab came back, after a 401…). Skipped
   * while an operation runs or the session is first read; its answer is dropped if anything changed meanwhile. A
   * failure keeps what is shown (a passing 503 must not sign anyone out); from `unavailable` it stays unavailable.
   */
  function refreshSession(): Promise<void> {
    if (refreshing) return refreshing;
    const { status } = store.getState();
    if (disposed || current || status === 'restoring') return Promise.resolve();
    const startedAt = epoch;
    refreshing = (async () => {
      let restored: RestoredSession;
      try {
        restored = await api.restoreSession();
      } catch {
        return;
      }
      if (disposed || current || epoch !== startedAt) return;
      setState(applyRestored(restored));
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function login(raw: { email: string; password: string }): Promise<AuthOutcome> {
    const input = validateLogin(raw);
    if (!input.ok) return invalid(input.error);
    const result = await run(
      'login',
      (signal) => api.login(input.value, { signal }),
      (signed): Partial<AuthState> => (signed.kind === 'authenticated' ? signedIn(signed.session) : { ...unverified(), lastEmail: input.value.email }),
    );
    if (result.ok) signals?.publish();
    return outcome(result);
  }

  /** "Увійти в деморежим" — only when the adapter can (`canStartDemoSession`). */
  async function startDemoSession(): Promise<AuthOutcome> {
    const start = api.startDemoSession;
    if (!start) return fail({ code: 'unavailable' });
    return outcome(await run('demo', async (signal) => ok(await start({ signal })), signedIn));
  }

  async function register(raw: { displayName: string; handle?: string; email: string; password: string; confirmPassword: string }): Promise<AuthOutcome> {
    const input = validateRegistration(raw, { requireHandle: api.mode === 'account' });
    if (!input.ok) return invalid(input.error);
    const { displayName, email } = input.value;
    return outcome(await run('register', (signal) => api.register(input.value, { signal }), (delivery) => ({ verification: { email, displayName, delivery } })));
  }

  /** Demo: the code of the registration in progress. */
  async function verify(raw: { code: string }): Promise<AuthOutcome> {
    const pending = store.getState().verification;
    if (!pending) return fail({ code: 'no-pending-verification' });
    const input = validateVerification(pending.email, raw);
    if (!input.ok) return invalid(input.error);
    return outcome(await run('verify', (signal) => api.verify(input.value, { signal }), signedIn));
  }

  /** Account: the verification mail again — neutral, whatever the address. */
  async function resendVerification(raw: { email: string }): Promise<AuthOutcome> {
    const resend = api.resendVerification;
    if (!resend) return fail({ code: 'unavailable' });
    const email = validateResetRequest(raw);
    if (!email.ok) return invalid(email.error);
    const displayName = store.getState().verification?.displayName ?? '';
    return outcome(
      await run('resend', (signal) => resend(email.value, { signal }), (delivery) => ({ verification: { email: email.value, displayName, delivery }, lastEmail: email.value })),
    );
  }

  /**
   * Reads the session again inside an operation that changed the account (verified, reset). Null when that read
   * failed: the change itself succeeded, but who is signed in is not known — `unavailable`, never guessed.
   */
  async function readAfter(signal: AbortSignal): Promise<RestoredSession | null> {
    try {
      return await api.restoreSession({ signal });
    } catch (error) {
      if (isAbortError(error) || signal.aborted) throw error;
      return null;
    }
  }

  const unknownState = (): Partial<AuthState> => {
    clearExpiry();
    return { status: 'unavailable', session: null };
  };

  /**
   * Account: confirms the address with the token from the link (kept by the screen in memory only). Verification
   * is not a sign-in: afterwards the state of THIS browser's cookie is read again — signed in only if it holds a
   * session of the now verified account.
   */
  async function confirmEmail(token: string): Promise<AuthOutcome> {
    const confirm = api.confirmEmail;
    if (!confirm) return fail({ code: 'unavailable' });
    const result = await run(
      'verify',
      async (signal): Promise<Result<RestoredSession | null, 'invalid-link' | 'rate-limited'>> => {
        const confirmed = await confirm(token, { signal });
        return confirmed.ok ? ok(await readAfter(signal)) : confirmed;
      },
      (restored) => ({ ...(restored === null ? unknownState() : applyRestored(restored)), verification: null, notice: 'email-verified' }),
    );
    if (result.ok) signals?.publish();
    return outcome(result);
  }

  async function requestPasswordReset(raw: { email: string }): Promise<AuthOutcome> {
    const email = validateResetRequest(raw);
    if (!email.ok) return invalid(email.error);
    return outcome(
      await run('reset-request', (signal) => api.requestPasswordReset(email.value, { signal }), (delivery) => ({ passwordReset: { email: email.value, delivery } })),
    );
  }

  /** Demo: the code of the reset in progress. */
  async function resetPassword(raw: { code: string; password: string; confirmPassword: string }): Promise<AuthOutcome> {
    const pending = store.getState().passwordReset;
    if (!pending) return fail({ code: 'no-pending-reset' });
    const input = validatePasswordReset(pending.email, raw);
    if (!input.ok) return invalid(input.error);
    return outcome(
      await run('reset', (signal) => api.resetPassword(input.value, { signal }), () => ({ passwordReset: null, lastEmail: pending.email, notice: 'password-changed' })),
    );
  }

  /**
   * Account: a new password with the token from the link. The reset ends every session of the account and signs
   * nobody in: the session is read again (normally a guest now), and the user signs in with the new password.
   */
  async function resetPasswordWithLink(token: string, raw: { password: string; confirmPassword: string }): Promise<AuthOutcome> {
    const reset = api.resetPasswordWithLink;
    if (!reset) return fail({ code: 'unavailable' });
    const password = validateNewPassword(raw);
    if (!password.ok) return invalid(password.error);
    const result = await run(
      'reset',
      async (signal): Promise<Result<RestoredSession | null, 'invalid-link' | 'rate-limited' | FieldRejection>> => {
        const done = await reset({ token, password: password.value }, { signal });
        return done.ok ? ok(await readAfter(signal)) : done;
      },
      (restored) => ({ ...(restored === null ? unknownState() : applyRestored(restored)), passwordReset: null, lastEmail: null, notice: 'password-changed' }),
    );
    if (result.ok) signals?.publish();
    return outcome(result);
  }

  /**
   * Signs out. Any running operation is cancelled at once (its late answer is dropped). The session ends here only
   * once it has ended where it is kept: if the API cannot end it (503, offline), the user stays signed in and is
   * told — no false "signed out" over a session that still works. Chat, Music and Social state is NOT touched —
   * it is demo data of this device, not of the account (AUTH_MODULE.md).
   */
  async function logout(): Promise<Result<null, 'unavailable' | 'cancelled'>> {
    if (disposed) return fail('cancelled');
    current?.abort();
    const controller = new AbortController();
    current = controller;
    clearExpiry();
    const wasSignedIn = store.getState().status === 'authenticated';
    store.setState({ operation: 'logout', notice: null });
    try {
      await api.logout();
    } catch {
      if (disposed || current !== controller) return fail('cancelled');
      current = null;
      const { session } = store.getState();
      if (session) scheduleExpiry(session);
      store.setState({ operation: null });
      return fail('unavailable');
    }
    if (disposed || current !== controller) return fail('cancelled');
    current = null;
    setState({ ...SIGNED_OUT, operation: null, lastEmail: null, notice: wasSignedIn ? 'signed-out' : null });
    signals?.publish();
    return ok(null);
  }

  /**
   * A call that needs the session (the session list) — dropped if who is signed in changed meanwhile; a 401 ends
   * the local session with a notice (the server no longer knows it).
   */
  async function withSession<T>(call: () => Promise<T>): Promise<Result<T, 'unavailable' | 'cancelled'>> {
    if (disposed || store.getState().status !== 'authenticated') return fail('cancelled');
    const startedAt = epoch;
    let value: T;
    try {
      value = await call();
    } catch (error) {
      if (disposed || epoch !== startedAt) return fail('cancelled');
      if (error instanceof SessionEndedError) {
        endSession('session-ended');
        return fail('cancelled');
      }
      return fail('unavailable');
    }
    if (disposed || epoch !== startedAt) return fail('cancelled');
    return ok(value);
  }

  function listSessions(): Promise<Result<SessionListing, 'unavailable' | 'cancelled'>> {
    const port = api.sessions;
    return port ? withSession(() => port.list()) : Promise.resolve(fail('unavailable'));
  }

  /** Another session of the caller. The current one ends through `logout` only. */
  function revokeSession(sessionId: string): Promise<Result<null, 'unavailable' | 'cancelled'>> {
    const port = api.sessions;
    return port ? withSession(async () => (await port.revoke(sessionId), null)) : Promise.resolve(fail('unavailable'));
  }

  function revokeOtherSessions(): Promise<Result<number, 'unavailable' | 'cancelled'>> {
    const port = api.sessions;
    return port ? withSession(() => port.revokeOthers()) : Promise.resolve(fail('unavailable'));
  }

  function getCurrentUser(): AuthUser | null {
    return store.getState().session?.user ?? null;
  }

  /** A screen with a running form operation was left: cancel it (restore and logout are not a screen's). */
  function cancelPending(): void {
    const { operation } = store.getState();
    if (!current || operation === 'restore' || operation === 'logout') return;
    current.abort();
    current = null;
    store.setState({ operation: null });
  }

  function clearNotice(): void {
    if (store.getState().notice !== null) store.setState({ notice: null });
  }

  const unsubscribe = signals?.subscribe(() => void refreshSession());

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    unsubscribe?.();
    current?.abort();
    current = null;
    clearExpiry();
  }

  return {
    mode: api.mode,
    localMailbox: api.localMailbox,
    restoreSession,
    refreshSession,
    login,
    startDemoSession,
    canStartDemoSession: api.startDemoSession !== undefined,
    canManageSessions: api.sessions !== undefined,
    register,
    verify,
    resendVerification,
    confirmEmail,
    requestPasswordReset,
    resetPassword,
    resetPasswordWithLink,
    logout,
    listSessions,
    revokeSession,
    revokeOtherSessions,
    getCurrentUser,
    cancelPending,
    clearNotice,
    dispose,
  };
}

export type AuthUseCases = ReturnType<typeof createAuthUseCases>;
