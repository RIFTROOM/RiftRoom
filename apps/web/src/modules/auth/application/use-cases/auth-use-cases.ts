import type { AuthErrorCode } from '../../domain/errors';
import {
  validateLogin,
  validatePasswordReset,
  validateRegistration,
  validateResetRequest,
  validateVerification,
  type FieldErrors,
} from '../../domain/forms';
import { fail, ok, type Result } from '../../domain/result';
import { isExpired, type AuthSession, type AuthUser } from '../../domain/session';
import type { AuthApiPort } from '../ports/auth-api.port';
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
}

const SYSTEM_TIMERS: AuthTimers = {
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof globalThis.setTimeout>),
};

// setTimeout fires immediately for delays above 2^31-1 ms (~24.8 days).
const MAX_TIMER_MS = 2_147_483_647;

const SIGNED_OUT = { status: 'guest', session: null, verification: null, passwordReset: null } as const satisfies Partial<AuthState>;

const isAbortError = (error: unknown) => typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';

const invalid = (fields: FieldErrors): AuthOutcome => fail({ fields });
const outcome = (result: Result<unknown, AuthErrorCode>): AuthOutcome => (result.ok ? ok(null) : fail({ code: result.error }));

/**
 * Auth use cases — the AuthApiPort and the store only (no React, no router, no browser storage).
 *
 * Concurrency: one operation at a time. A second submit while one runs is refused with `busy`
 * (the forms are disabled anyway). `logout` and `dispose` cancel the running one: its late answer is
 * dropped, so a sign-in that completes after "Вийти" never brings the session back. Screens cancel
 * their own operation when they unmount (`cancelPending`).
 */
export function createAuthUseCases({ api, store, now = () => new Date(), timers = SYSTEM_TIMERS }: AuthUseCaseDeps) {
  let disposed = false;
  let current: AbortController | null = null;
  let expiryTimer: unknown = null;

  function clearExpiry(): void {
    if (expiryTimer !== null) timers.clearTimeout(expiryTimer);
    expiryTimer = null;
  }

  /** The session ends on its own at `expiresAt` (a long-open tab does not keep a stale session). */
  function scheduleExpiry(session: AuthSession): void {
    clearExpiry();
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

  function endSession(notice: AuthState['notice']): void {
    clearExpiry();
    store.setState({ ...SIGNED_OUT, notice });
    api.logout().catch(() => {
      // The local session is already gone; a failed clean-up where it is kept changes nothing here.
    });
  }

  function signedIn(session: AuthSession): Partial<AuthState> {
    scheduleExpiry(session);
    return { status: 'authenticated', session, verification: null, passwordReset: null, lastEmail: null, notice: null };
  }

  /**
   * Runs one operation: refuses a second one (`busy`), exposes it as `operation` while it runs,
   * applies its result in ONE store update, and drops it if it was cancelled meanwhile.
   */
  async function run<T, E extends AuthErrorCode>(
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
    store.setState(result.ok ? { ...onSuccess(result.value), operation: null } : { operation: null });
    return result;
  }

  /** On start: bring back the session of this tab, or settle as a guest (with a notice if it was lost). */
  async function restoreSession(): Promise<void> {
    const result = await run(
      'restore',
      async () => ok(await api.restoreSession()),
      (restored): Partial<AuthState> => {
        if (restored.kind === 'restored') {
          if (!isExpired(restored.session, now())) return signedIn(restored.session);
          // The adapter should not have returned it; clean it up where it is kept anyway.
          api.logout().catch(() => {});
          return { ...SIGNED_OUT, notice: 'session-expired' };
        }
        if (restored.kind === 'expired') return { ...SIGNED_OUT, notice: 'session-expired' };
        if (restored.kind === 'invalid') return { ...SIGNED_OUT, notice: 'session-invalid' };
        return SIGNED_OUT;
      },
    );
    // The adapter failed: the app still works, as a guest.
    if (!result.ok && result.error === 'unavailable') store.setState(SIGNED_OUT);
  }

  async function login(raw: { email: string; password: string }): Promise<AuthOutcome> {
    const input = validateLogin(raw);
    if (!input.ok) return invalid(input.error);
    return outcome(await run('login', (signal) => api.login(input.value, { signal }), signedIn));
  }

  /** "Увійти в деморежим" — only when the adapter can (`canStartDemoSession`). */
  async function startDemoSession(): Promise<AuthOutcome> {
    const start = api.startDemoSession;
    if (!start) return fail({ code: 'unavailable' });
    return outcome(await run('demo', async (signal) => ok(await start({ signal })), signedIn));
  }

  async function register(raw: { displayName: string; email: string; password: string; confirmPassword: string }): Promise<AuthOutcome> {
    const input = validateRegistration(raw);
    if (!input.ok) return invalid(input.error);
    const { displayName, email } = input.value;
    return outcome(await run('register', (signal) => api.register(input.value, { signal }), (delivery) => ({ verification: { email, displayName, delivery } })));
  }

  async function verify(raw: { code: string }): Promise<AuthOutcome> {
    const pending = store.getState().verification;
    if (!pending) return fail({ code: 'no-pending-verification' });
    const input = validateVerification(pending.email, raw);
    if (!input.ok) return invalid(input.error);
    return outcome(await run('verify', (signal) => api.verify(input.value, { signal }), signedIn));
  }

  async function requestPasswordReset(raw: { email: string }): Promise<AuthOutcome> {
    const email = validateResetRequest(raw);
    if (!email.ok) return invalid(email.error);
    return outcome(
      await run('reset-request', async (signal) => ok(await api.requestPasswordReset(email.value, { signal })), (delivery) => ({ passwordReset: { email: email.value, delivery } })),
    );
  }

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
   * Signs out: the session is gone from the UI at once (no stale profile while the adapter answers),
   * any running operation is cancelled. Chat, Music and Social state is NOT touched — it is demo data
   * of this device, not of the account (documented in AUTH_MODULE.md).
   */
  async function logout(): Promise<void> {
    if (disposed) return;
    current?.abort();
    current = null;
    clearExpiry();
    const wasSignedIn = store.getState().status === 'authenticated';
    store.setState({ ...SIGNED_OUT, operation: null, lastEmail: null, notice: wasSignedIn ? 'signed-out' : null });
    try {
      await api.logout();
    } catch {
      // Already signed out locally; see endSession.
    }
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

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    current?.abort();
    current = null;
    clearExpiry();
  }

  return {
    restoreSession,
    login,
    startDemoSession,
    canStartDemoSession: api.startDemoSession !== undefined,
    register,
    verify,
    requestPasswordReset,
    resetPassword,
    logout,
    getCurrentUser,
    cancelPending,
    clearNotice,
    dispose,
  };
}

export type AuthUseCases = ReturnType<typeof createAuthUseCases>;
