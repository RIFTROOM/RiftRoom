import { describe, expect, it, vi } from 'vitest';
import { createAuthModule } from '../auth.module';
import { SessionEndedError, type AuthApiPort, type AuthSignalsPort, type RestoredSession, type SessionManagementPort } from '../application/ports/auth-api.port';
import { createAuthStore, INITIAL_AUTH_STATE } from '../application/state/auth-store';
import { createAuthUseCases, type AuthTimers } from '../application/use-cases/auth-use-cases';
import type { Email } from '../domain/credentials';
import { createAccountSession, createAccountUser, createAuthUser, createSession, type AuthSession } from '../domain/session';

const NOW = new Date('2026-12-03T10:00:00.000Z');
const EMAIL = 'olena@example.com' as Email;

function sessionFor(name = 'Олена', email: string = EMAIL, lifetimeMs = 60 * 60 * 1000): AuthSession {
  const user = createAuthUser({ id: 'u1', displayName: name, email, emailVerified: true });
  if (!user.ok) throw new Error('fixture');
  return createSession(user.value, 'demo', NOW, lifetimeMs);
}

const signed = (session: AuthSession = sessionFor()) => ({ kind: 'authenticated' as const, session });

/** A deferred promise: the test decides when (and how) an adapter call ends. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** A fake port whose calls answer immediately unless a test replaces them. */
function fakeApi(overrides: Partial<AuthApiPort> = {}): AuthApiPort & { logoutCalls: number } {
  const api = {
    mode: 'demo' as const,
    logoutCalls: 0,
    restoreSession: async (): Promise<RestoredSession> => ({ kind: 'none' }),
    login: async () => ({ ok: true as const, value: signed() }),
    register: async () => ({ ok: true as const, value: { channel: 'demo' as const, code: '424242' } }),
    verify: async () => ({ ok: true as const, value: sessionFor() }),
    requestPasswordReset: async () => ({ ok: true as const, value: { channel: 'demo' as const, code: '777777' } }),
    resetPassword: async () => ({ ok: true as const, value: null }),
    logout: async () => {
      api.logoutCalls += 1;
    },
    startDemoSession: async () => sessionFor('Демо-користувач', 'demo@riftroom.example'),
    ...overrides,
  };
  return api;
}

/** Manual timers: the test fires them. */
function manualTimers() {
  const pending = new Map<number, { callback: () => void; ms: number }>();
  let next = 0;
  const timers: AuthTimers = {
    setTimeout: (callback, ms) => {
      next += 1;
      pending.set(next, { callback, ms });
      return next;
    },
    clearTimeout: (handle) => {
      pending.delete(handle as number);
    },
  };
  return {
    timers,
    pending,
    fireAll() {
      const due = [...pending.values()];
      pending.clear();
      for (const timer of due) timer.callback();
    },
  };
}

function setup(api: AuthApiPort = fakeApi(), options: { now?: () => Date; timers?: AuthTimers } = {}) {
  const store = createAuthStore();
  const useCases = createAuthUseCases({ api, store, now: options.now ?? (() => NOW), timers: options.timers ?? manualTimers().timers });
  return { store, useCases };
}

const LOGIN = { email: ' Olena@Example.com ', password: 'secret password' };
const REGISTRATION = { displayName: 'Олена', email: EMAIL, password: 'secret password', confirmPassword: 'secret password' };

describe('restoreSession', () => {
  it('starts as "restoring" (nothing decided yet), then settles as a guest', async () => {
    const { store, useCases } = setup();
    expect(store.getState()).toEqual(INITIAL_AUTH_STATE);
    await useCases.restoreSession();
    expect(store.getState()).toMatchObject({ status: 'guest', session: null, operation: null, notice: null });
  });

  it('brings back a stored session', async () => {
    const session = sessionFor();
    const { store, useCases } = setup(fakeApi({ restoreSession: async () => ({ kind: 'restored', session }) }));
    await useCases.restoreSession();
    expect(store.getState()).toMatchObject({ status: 'authenticated', session });
    expect(useCases.getCurrentUser()).toBe(session.user);
  });

  it.each([
    ['expired', 'session-expired'],
    ['invalid', 'session-invalid'],
  ] as const)('a lost session (%s) → guest, with a notice', async (kind, notice) => {
    const { store, useCases } = setup(fakeApi({ restoreSession: async () => ({ kind }) }));
    await useCases.restoreSession();
    expect(store.getState()).toMatchObject({ status: 'guest', session: null, notice });
  });

  it('a "restored" session that is already over is treated as expired and cleaned up', async () => {
    const api = fakeApi({ restoreSession: async () => ({ kind: 'restored', session: sessionFor('Олена', EMAIL, -1) }) });
    const { store, useCases } = setup(api);
    await useCases.restoreSession();
    expect(store.getState()).toMatchObject({ status: 'guest', notice: 'session-expired' });
    expect(api.logoutCalls).toBe(1);
  });

  it('a failure to read the session is "unavailable" — never a guest (503 is not "signed out")', async () => {
    const restoreSession = vi.fn<AuthApiPort['restoreSession']>().mockRejectedValueOnce(new Error('503')).mockResolvedValueOnce({ kind: 'restored', session: sessionFor() });
    const { store, useCases } = setup(fakeApi({ restoreSession }));
    await useCases.restoreSession();
    expect(store.getState()).toMatchObject({ status: 'unavailable', session: null, operation: null });
    // "Спробувати ще раз".
    await useCases.restoreSession();
    expect(store.getState()).toMatchObject({ status: 'authenticated' });
  });

  it('the module factory restores at once', async () => {
    const session = sessionFor();
    // The fixture session lives from the fixed NOW: the factory must read the same clock, not the system time.
    const module = createAuthModule({ api: fakeApi({ restoreSession: async () => ({ kind: 'restored', session }) }), now: () => NOW, timers: manualTimers().timers });
    expect(module.store.getState().operation).toBe('restore');
    await vi.waitFor(() => expect(module.store.getState().status).toBe('authenticated'));
    module.dispose();
  });
});

describe('login and the demo session', () => {
  it('validates first: invalid fields never reach the adapter', async () => {
    const login = vi.fn();
    const { useCases } = setup(fakeApi({ login }));
    await expect(useCases.login({ email: 'nope', password: '' })).resolves.toEqual({ ok: false, error: { fields: { email: 'email-invalid', password: 'password-required' } } });
    expect(login).not.toHaveBeenCalled();
  });

  it('passes the normalised input, shows the operation, then the session — in one update', async () => {
    const call = deferred<Awaited<ReturnType<AuthApiPort['login']>>>();
    const login = vi.fn(() => call.promise);
    const { store, useCases } = setup(fakeApi({ login }));
    const pending = useCases.login(LOGIN);
    expect(store.getState().operation).toBe('login');
    expect(login).toHaveBeenCalledWith({ email: EMAIL, password: 'secret password' }, { signal: expect.any(AbortSignal) });
    const updates: unknown[] = [];
    store.subscribe((state) => updates.push({ status: state.status, operation: state.operation }));
    call.resolve({ ok: true, value: signed() });
    await expect(pending).resolves.toEqual({ ok: true, value: null });
    expect(updates).toEqual([{ status: 'authenticated', operation: null }]);
  });

  it('a refusal is a form error; the user stays a guest', async () => {
    const { store, useCases } = setup(fakeApi({ login: async () => ({ ok: false, error: 'invalid-credentials' }) }));
    await useCases.restoreSession();
    await expect(useCases.login(LOGIN)).resolves.toEqual({ ok: false, error: { code: 'invalid-credentials' } });
    expect(store.getState()).toMatchObject({ status: 'guest', operation: null });
  });

  it('an adapter crash is "unavailable" (no exception escapes)', async () => {
    const { useCases } = setup(fakeApi({ login: () => Promise.reject(new TypeError('network')) }));
    await expect(useCases.login(LOGIN)).resolves.toEqual({ ok: false, error: { code: 'unavailable' } });
  });

  it('starts the demo session when the adapter can', async () => {
    const { store, useCases } = setup();
    expect(useCases.canStartDemoSession).toBe(true);
    await expect(useCases.startDemoSession()).resolves.toEqual({ ok: true, value: null });
    expect(store.getState().session?.user.displayName).toBe('Демо-користувач');
  });

  it('an adapter without the demo capability does not offer it', async () => {
    const { startDemoSession: _none, ...api } = fakeApi();
    const { useCases } = setup(api);
    expect(useCases.canStartDemoSession).toBe(false);
    await expect(useCases.startDemoSession()).resolves.toEqual({ ok: false, error: { code: 'unavailable' } });
  });
});

describe('concurrency and cancellation', () => {
  it('one operation at a time: a second submit is refused as busy', async () => {
    const call = deferred<Awaited<ReturnType<AuthApiPort['login']>>>();
    const login = vi.fn(() => call.promise);
    const { useCases } = setup(fakeApi({ login }));
    const first = useCases.login(LOGIN);
    await expect(useCases.login(LOGIN)).resolves.toEqual({ ok: false, error: { code: 'busy' } });
    await expect(useCases.register(REGISTRATION)).resolves.toEqual({ ok: false, error: { code: 'busy' } });
    expect(login).toHaveBeenCalledTimes(1);
    call.resolve({ ok: true, value: signed() });
    await expect(first).resolves.toEqual({ ok: true, value: null });
  });

  it('logout during a sign-in cancels it: the late answer never brings the session back', async () => {
    const call = deferred<Awaited<ReturnType<AuthApiPort['login']>>>();
    let signal: AbortSignal | undefined;
    const { store, useCases } = setup(
      fakeApi({
        login: (_input, options) => {
          signal = options?.signal;
          return call.promise;
        },
      }),
    );
    await useCases.restoreSession();
    const pending = useCases.login(LOGIN);
    await useCases.logout();
    expect(signal?.aborted).toBe(true);
    call.resolve({ ok: true, value: signed() });
    await expect(pending).resolves.toEqual({ ok: false, error: { code: 'cancelled' } });
    expect(store.getState()).toMatchObject({ status: 'guest', session: null, operation: null });
  });

  it('a screen that is left cancels its own operation (and not restore)', async () => {
    const restore = deferred<RestoredSession>();
    const { store, useCases } = setup(fakeApi({ restoreSession: () => restore.promise }));
    const restoring = useCases.restoreSession();
    useCases.cancelPending();
    expect(store.getState().operation).toBe('restore');
    restore.resolve({ kind: 'none' });
    await restoring;

    const call = deferred<Awaited<ReturnType<AuthApiPort['login']>>>();
    const { store: store2, useCases: useCases2 } = setup(fakeApi({ login: () => call.promise }));
    const pending = useCases2.login(LOGIN);
    useCases2.cancelPending();
    expect(store2.getState().operation).toBeNull();
    call.resolve({ ok: true, value: signed() });
    await expect(pending).resolves.toEqual({ ok: false, error: { code: 'cancelled' } });
    expect(store2.getState().session).toBeNull();
    // Cancelled → the next operation is allowed at once.
    await expect(useCases2.startDemoSession()).resolves.toEqual({ ok: true, value: null });
  });

  it('an AbortError from the adapter is a cancellation, not a failure', async () => {
    const { useCases } = setup(fakeApi({ login: () => Promise.reject(new DOMException('x', 'AbortError')) }));
    await expect(useCases.login(LOGIN)).resolves.toEqual({ ok: false, error: { code: 'cancelled' } });
  });

  it('dispose cancels, drops late results, stops the expiry timer and refuses new work', async () => {
    const call = deferred<Awaited<ReturnType<AuthApiPort['login']>>>();
    const clock = manualTimers();
    const api = fakeApi({ login: () => call.promise });
    const { store, useCases } = setup(api, { timers: clock.timers });
    await useCases.startDemoSession();
    expect(clock.pending.size).toBe(1);
    const session = store.getState().session;
    const pending = useCases.login(LOGIN);
    useCases.dispose();
    useCases.dispose();
    expect(clock.pending.size).toBe(0);
    call.resolve({ ok: true, value: signed(sessionFor('Інша')) });
    await expect(pending).resolves.toEqual({ ok: false, error: { code: 'cancelled' } });
    expect(store.getState().session).toBe(session);
    await expect(useCases.startDemoSession()).resolves.toEqual({ ok: false, error: { code: 'cancelled' } });
    await useCases.logout();
    expect(api.logoutCalls).toBe(0);
  });
});

describe('registration and verification', () => {
  it('register → pending verification (no session) → verify signs in', async () => {
    const verify = vi.fn(async () => ({ ok: true as const, value: sessionFor() }));
    const { store, useCases } = setup(fakeApi({ verify }));
    await useCases.restoreSession();
    await expect(useCases.register(REGISTRATION)).resolves.toEqual({ ok: true, value: null });
    expect(store.getState()).toMatchObject({
      status: 'guest',
      verification: { email: EMAIL, displayName: 'Олена', delivery: { channel: 'demo', code: '424242' } },
    });
    await expect(useCases.verify({ code: '42 42 42' })).resolves.toEqual({ ok: true, value: null });
    expect(verify).toHaveBeenCalledWith({ email: EMAIL, code: '424242' }, { signal: expect.any(AbortSignal) });
    expect(store.getState()).toMatchObject({ status: 'authenticated', verification: null });
  });

  it('register refusals and invalid fields', async () => {
    const { useCases } = setup(fakeApi({ register: async () => ({ ok: false, error: 'email-taken' }) }));
    await expect(useCases.register({ ...REGISTRATION, confirmPassword: 'different' })).resolves.toEqual({ ok: false, error: { fields: { confirmPassword: 'password-mismatch' } } });
    await expect(useCases.register(REGISTRATION)).resolves.toEqual({ ok: false, error: { code: 'email-taken' } });
  });

  it('verify without a registration, with a bad code, with a wrong one', async () => {
    const { useCases } = setup(fakeApi({ verify: async () => ({ ok: false, error: 'invalid-code' }) }));
    await expect(useCases.verify({ code: '424242' })).resolves.toEqual({ ok: false, error: { code: 'no-pending-verification' } });
    await useCases.register(REGISTRATION);
    await expect(useCases.verify({ code: '42' })).resolves.toEqual({ ok: false, error: { fields: { code: 'code-invalid' } } });
    await expect(useCases.verify({ code: '000000' })).resolves.toEqual({ ok: false, error: { code: 'invalid-code' } });
  });
});

describe('password reset', () => {
  it('request → pending reset → reset: back to sign-in with the address prefilled and a notice', async () => {
    const { store, useCases } = setup();
    await expect(useCases.requestPasswordReset({ email: 'OLENA@example.com' })).resolves.toEqual({ ok: true, value: null });
    expect(store.getState().passwordReset).toEqual({ email: EMAIL, delivery: { channel: 'demo', code: '777777' } });
    await expect(useCases.resetPassword({ code: '777777', password: 'new password', confirmPassword: 'new password' })).resolves.toEqual({ ok: true, value: null });
    expect(store.getState()).toMatchObject({ passwordReset: null, lastEmail: EMAIL, notice: 'password-changed', status: 'restoring' });
  });

  it('refusals', async () => {
    const { useCases } = setup(fakeApi({ resetPassword: async () => ({ ok: false, error: 'code-expired' }) }));
    await expect(useCases.resetPassword({ code: '1', password: '', confirmPassword: '' })).resolves.toEqual({ ok: false, error: { code: 'no-pending-reset' } });
    await expect(useCases.requestPasswordReset({ email: '' })).resolves.toEqual({ ok: false, error: { fields: { email: 'email-required' } } });
    await useCases.requestPasswordReset({ email: EMAIL });
    await expect(useCases.resetPassword({ code: '777777', password: 'short', confirmPassword: 'short' })).resolves.toEqual({ ok: false, error: { fields: { password: 'password-too-short' } } });
    await expect(useCases.resetPassword({ code: '777777', password: 'new password', confirmPassword: 'new password' })).resolves.toEqual({ ok: false, error: { code: 'code-expired' } });
  });
});

describe('logout and expiry', () => {
  it('logout ends the session only once it has ended where it is kept (no false success)', async () => {
    const logout = deferred<void>();
    let calls = 0;
    const { store, useCases } = setup(
      fakeApi({
        logout: () => {
          calls += 1;
          return logout.promise;
        },
      }),
    );
    await useCases.startDemoSession();
    const pending = useCases.logout();
    expect(store.getState()).toMatchObject({ status: 'authenticated', operation: 'logout' });
    logout.resolve();
    await expect(pending).resolves.toEqual({ ok: true, value: null });
    expect(store.getState()).toMatchObject({ status: 'guest', session: null, notice: 'signed-out', operation: null });
    expect(useCases.getCurrentUser()).toBeNull();
    expect(calls).toBe(1);
  });

  it('a failed logout keeps the session and says so; a guest gets no "signed out" notice', async () => {
    const logout = vi.fn<AuthApiPort['logout']>().mockRejectedValueOnce(new Error('503')).mockResolvedValue();
    const { store, useCases } = setup(fakeApi({ logout }));
    await useCases.startDemoSession();
    const session = store.getState().session;
    await expect(useCases.logout()).resolves.toEqual({ ok: false, error: 'unavailable' });
    expect(store.getState()).toMatchObject({ status: 'authenticated', session, operation: null, notice: null });
    await expect(useCases.logout()).resolves.toEqual({ ok: true, value: null });
    expect(store.getState()).toMatchObject({ status: 'guest', notice: 'signed-out' });
    await useCases.logout();
    expect(store.getState()).toMatchObject({ status: 'guest', notice: null });
  });

  it('the session ends by itself at expiresAt', async () => {
    let now = NOW;
    const clock = manualTimers();
    const api = fakeApi();
    const { store, useCases } = setup(api, { now: () => now, timers: clock.timers });
    await useCases.login(LOGIN);
    expect([...clock.pending.values()][0]?.ms).toBe(60 * 60 * 1000);
    now = new Date(NOW.getTime() + 60 * 60 * 1000);
    clock.fireAll();
    expect(store.getState()).toMatchObject({ status: 'guest', session: null, notice: 'session-expired' });
    expect(api.logoutCalls).toBe(1);
  });

  it('a timer that fires early (clamped delay) re-arms instead of ending the session', async () => {
    const clock = manualTimers();
    const { store, useCases } = setup(fakeApi({ login: async () => ({ ok: true, value: signed(sessionFor('Олена', EMAIL, 40 * 24 * 60 * 60 * 1000)) }) }), { timers: clock.timers });
    await useCases.login(LOGIN);
    expect([...clock.pending.values()][0]?.ms).toBe(2_147_483_647);
    clock.fireAll();
    expect(store.getState().status).toBe('authenticated');
    expect(clock.pending.size).toBe(1);
  });

  it('clearNotice forgets a shown notice', async () => {
    const { store, useCases } = setup(fakeApi({ restoreSession: async () => ({ kind: 'invalid' }) }));
    await useCases.restoreSession();
    useCases.clearNotice();
    expect(store.getState().notice).toBeNull();
  });
});

const ACCOUNT_USER = { id: '6f1c2a54-9d0e-4b8a-a7c1-2f3e4d5c6b7a', handle: 'olena', displayName: 'Олена' };
function accountSession(): AuthSession {
  const user = createAccountUser(ACCOUNT_USER);
  if (!user.ok) throw new Error('fixture');
  return createAccountSession(user.value);
}
function accountApi(overrides: Partial<AuthApiPort> = {}) {
  const { startDemoSession: _demo, ...api } = fakeApi({ mode: 'account', ...overrides });
  return api as AuthApiPort & { logoutCalls: number };
}
function signalsFake() {
  const listeners = new Set<() => void>();
  const signals: AuthSignalsPort & { published: number } = {
    published: 0,
    publish: () => {
      signals.published += 1;
    },
    subscribe: (listener) => (listeners.add(listener), () => listeners.delete(listener)),
  };
  return { signals, fire: () => listeners.forEach((listener) => listener()), listeners };
}
function setupAccount(api: AuthApiPort, signals?: AuthSignalsPort) {
  const store = createAuthStore();
  const useCases = createAuthUseCases({ api, store, now: () => NOW, timers: manualTimers().timers, signals });
  return { store, useCases };
}

describe('account mode (Stage 6.7): the server decides', () => {
  it('an unverified account is "unverified": no session, no profile, the address kept for resend', async () => {
    const { store, useCases } = setupAccount(accountApi({ login: async () => ({ ok: true, value: { kind: 'verification-required' } }) }));
    await useCases.restoreSession();
    await expect(useCases.login(LOGIN)).resolves.toEqual({ ok: true, value: null });
    expect(store.getState()).toMatchObject({ status: 'unverified', session: null, lastEmail: EMAIL });
    expect(useCases.getCurrentUser()).toBeNull();
  });

  it('an account session has no client-side expiry: no timer, the server ends it', async () => {
    const clock = manualTimers();
    const store = createAuthStore();
    const useCases = createAuthUseCases({ api: accountApi({ restoreSession: async () => ({ kind: 'restored', session: accountSession() }) }), store, now: () => NOW, timers: clock.timers });
    await useCases.restoreSession();
    expect(store.getState().status).toBe('authenticated');
    expect(clock.pending.size).toBe(0);
  });

  it('registration needs a handle for an account', async () => {
    const register = vi.fn(async () => ({ ok: true as const, value: { channel: 'email' as const, destination: EMAIL } }));
    const { store, useCases } = setupAccount(accountApi({ register }));
    await expect(useCases.register(REGISTRATION)).resolves.toEqual({ ok: false, error: { fields: { handle: 'handle-required' } } });
    expect(register).not.toHaveBeenCalled();
    await expect(useCases.register({ ...REGISTRATION, handle: 'olena' })).resolves.toEqual({ ok: true, value: null });
    expect(register).toHaveBeenCalledWith({ displayName: 'Олена', handle: 'olena', email: EMAIL, password: 'secret password' }, expect.anything());
    expect(store.getState()).toMatchObject({ status: 'restoring', verification: { email: EMAIL, delivery: { channel: 'email' } } });
  });

  it('confirmEmail is not a sign-in: the state is read again from the cookie', async () => {
    const confirmEmail = vi.fn(async () => ({ ok: true as const, value: null }));
    const restoreSession = vi.fn<AuthApiPort['restoreSession']>().mockResolvedValueOnce({ kind: 'none' }).mockResolvedValueOnce({ kind: 'none' });
    const { signals } = signalsFake();
    const { store, useCases } = setupAccount(accountApi({ confirmEmail, restoreSession }), signals);
    await useCases.restoreSession();
    await expect(useCases.confirmEmail('t'.repeat(43))).resolves.toEqual({ ok: true, value: null });
    // Verified in another browser: this one has no cookie — still a guest, told the address is confirmed.
    expect(store.getState()).toMatchObject({ status: 'guest', session: null, notice: 'email-verified' });
    expect(restoreSession).toHaveBeenCalledTimes(2);
    expect(signals.published).toBe(1);

    restoreSession.mockResolvedValueOnce({ kind: 'verification-required' }).mockResolvedValueOnce({ kind: 'restored', session: accountSession() });
    await useCases.restoreSession();
    expect(store.getState().status).toBe('unverified');
    await useCases.confirmEmail('t'.repeat(43));
    expect(store.getState()).toMatchObject({ status: 'authenticated', notice: 'email-verified' });
  });

  it('confirmEmail: a bad link is a form error; a failed re-read is "unavailable", not a guess', async () => {
    const { store, useCases } = setupAccount(
      accountApi({
        confirmEmail: vi.fn<NonNullable<AuthApiPort['confirmEmail']>>().mockResolvedValueOnce({ ok: false, error: 'invalid-link' }).mockResolvedValueOnce({ ok: true, value: null }),
        restoreSession: vi.fn<AuthApiPort['restoreSession']>().mockResolvedValueOnce({ kind: 'none' }).mockRejectedValueOnce(new Error('503')),
      }),
    );
    await useCases.restoreSession();
    await expect(useCases.confirmEmail('t'.repeat(43))).resolves.toEqual({ ok: false, error: { code: 'invalid-link' } });
    expect(store.getState().status).toBe('guest');
    await expect(useCases.confirmEmail('t'.repeat(43))).resolves.toEqual({ ok: true, value: null });
    expect(store.getState()).toMatchObject({ status: 'unavailable', session: null });
  });

  it('a reset by link signs nobody in: the session is read again (the server ended them all)', async () => {
    const resetPasswordWithLink = vi.fn(async () => ({ ok: true as const, value: null }));
    const restoreSession = vi.fn<AuthApiPort['restoreSession']>().mockResolvedValueOnce({ kind: 'restored', session: accountSession() }).mockResolvedValueOnce({ kind: 'none' });
    const { store, useCases } = setupAccount(accountApi({ resetPasswordWithLink, restoreSession }));
    await useCases.restoreSession();
    await expect(useCases.resetPasswordWithLink('t'.repeat(43), { password: 'short', confirmPassword: 'short' })).resolves.toEqual({ ok: false, error: { fields: { password: 'password-too-short' } } });
    await expect(useCases.resetPasswordWithLink('t'.repeat(43), { password: 'new password', confirmPassword: 'new password' })).resolves.toEqual({ ok: true, value: null });
    expect(resetPasswordWithLink).toHaveBeenCalledWith({ token: 't'.repeat(43), password: 'new password' }, expect.anything());
    expect(store.getState()).toMatchObject({ status: 'guest', session: null, notice: 'password-changed' });
  });

  it('another tab or coming back: the session is read again; a session gone elsewhere ends here with a notice', async () => {
    const restoreSession = vi.fn<AuthApiPort['restoreSession']>().mockResolvedValueOnce({ kind: 'restored', session: accountSession() }).mockResolvedValueOnce({ kind: 'none' });
    const { signals, fire, listeners } = signalsFake();
    const { store, useCases } = setupAccount(accountApi({ restoreSession }), signals);
    await useCases.restoreSession();
    fire();
    await vi.waitFor(() => expect(store.getState()).toMatchObject({ status: 'guest', notice: 'session-ended' }));
    useCases.dispose();
    expect(listeners.size).toBe(0);
  });

  it('refresh: a passing failure keeps what is shown; concurrent refreshes share one read; a late answer is dropped', async () => {
    const restoreSession = vi.fn<AuthApiPort['restoreSession']>().mockResolvedValueOnce({ kind: 'restored', session: accountSession() }).mockRejectedValueOnce(new Error('503'));
    const { store, useCases } = setupAccount(accountApi({ restoreSession }));
    await useCases.restoreSession();
    const session = store.getState().session;
    await useCases.refreshSession();
    expect(store.getState()).toMatchObject({ status: 'authenticated', session });

    const late = deferred<RestoredSession>();
    restoreSession.mockImplementationOnce(() => late.promise);
    const first = useCases.refreshSession();
    expect(useCases.refreshSession()).toBe(first);
    // Meanwhile the user signs out in this tab: the refresh that started before must not bring the session back.
    await useCases.logout();
    late.resolve({ kind: 'restored', session: accountSession() });
    await first;
    expect(store.getState()).toMatchObject({ status: 'guest', session: null });
  });

  it('sessions: listed only while signed in; a 401 ends the local session; an answer after a change is dropped', async () => {
    const listing = { sessions: [], truncated: false };
    const list = vi.fn<SessionManagementPort['list']>().mockResolvedValueOnce(listing).mockRejectedValueOnce(new SessionEndedError());
    const sessions: SessionManagementPort = { list, revoke: vi.fn(async () => {}), revokeOthers: vi.fn(async () => 3) };
    const { store, useCases } = setupAccount(accountApi({ sessions, restoreSession: async () => ({ kind: 'restored', session: accountSession() }) }));
    expect(useCases.canManageSessions).toBe(true);
    await expect(useCases.listSessions()).resolves.toEqual({ ok: false, error: 'cancelled' });
    await useCases.restoreSession();
    await expect(useCases.listSessions()).resolves.toEqual({ ok: true, value: listing });
    await expect(useCases.revokeOtherSessions()).resolves.toEqual({ ok: true, value: 3 });
    await expect(useCases.revokeSession('s2')).resolves.toEqual({ ok: true, value: null });
    await expect(useCases.listSessions()).resolves.toEqual({ ok: false, error: 'cancelled' });
    expect(store.getState()).toMatchObject({ status: 'guest', notice: 'session-ended' });

    const pending = deferred<{ sessions: never[]; truncated: boolean }>();
    const slow: SessionManagementPort = { ...sessions, list: () => pending.promise };
    const second = setupAccount(accountApi({ sessions: slow, restoreSession: async () => ({ kind: 'restored', session: accountSession() }) }));
    await second.useCases.restoreSession();
    const listed = second.useCases.listSessions();
    await second.useCases.logout();
    pending.resolve(listing);
    await expect(listed).resolves.toEqual({ ok: false, error: 'cancelled' });
  });

  it('resend: neutral, needs a valid address', async () => {
    const resendVerification = vi.fn(async () => ({ ok: true as const, value: { channel: 'email' as const, destination: EMAIL } }));
    const { store, useCases } = setupAccount(accountApi({ resendVerification }));
    await expect(useCases.resendVerification({ email: 'nope' })).resolves.toEqual({ ok: false, error: { fields: { email: 'email-invalid' } } });
    await expect(useCases.resendVerification({ email: ' Olena@Example.com ' })).resolves.toEqual({ ok: true, value: null });
    expect(store.getState()).toMatchObject({ lastEmail: EMAIL, verification: { email: EMAIL, delivery: { channel: 'email' } } });
  });
});
