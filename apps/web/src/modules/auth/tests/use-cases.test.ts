import { describe, expect, it, vi } from 'vitest';
import { createAuthModule } from '../auth.module';
import type { AuthApiPort, RestoredSession } from '../application/ports/auth-api.port';
import { createAuthStore, INITIAL_AUTH_STATE } from '../application/state/auth-store';
import { createAuthUseCases, type AuthTimers } from '../application/use-cases/auth-use-cases';
import type { Email } from '../domain/credentials';
import { createAuthUser, createSession, type AuthSession } from '../domain/session';

const NOW = new Date('2026-12-03T10:00:00.000Z');
const EMAIL = 'olena@example.com' as Email;

function sessionFor(name = 'Олена', email: string = EMAIL, lifetimeMs = 60 * 60 * 1000): AuthSession {
  const user = createAuthUser({ id: 'u1', displayName: name, email, emailVerified: true });
  if (!user.ok) throw new Error('fixture');
  return createSession(user.value, 'demo', NOW, lifetimeMs);
}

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
    logoutCalls: 0,
    restoreSession: async (): Promise<RestoredSession> => ({ kind: 'none' }),
    login: async () => ({ ok: true as const, value: sessionFor() }),
    register: async () => ({ ok: true as const, value: { channel: 'demo' as const, code: '424242' } }),
    verify: async () => ({ ok: true as const, value: sessionFor() }),
    requestPasswordReset: async () => ({ channel: 'demo' as const, code: '777777' }),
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

  it('an adapter failure still leaves a working app — as a guest', async () => {
    const { store, useCases } = setup(fakeApi({ restoreSession: () => Promise.reject(new Error('storage blocked')) }));
    await useCases.restoreSession();
    expect(store.getState()).toMatchObject({ status: 'guest', operation: null });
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
    call.resolve({ ok: true, value: sessionFor() });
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
    call.resolve({ ok: true, value: sessionFor() });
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
    call.resolve({ ok: true, value: sessionFor() });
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
    call.resolve({ ok: true, value: sessionFor() });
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
    call.resolve({ ok: true, value: sessionFor('Інша') });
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
  it('logout clears the session at once (no stale profile), tells the user, ends it where it is kept', async () => {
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
    expect(store.getState()).toMatchObject({ status: 'guest', session: null, notice: 'signed-out' });
    expect(useCases.getCurrentUser()).toBeNull();
    logout.resolve();
    await pending;
    expect(calls).toBe(1);
  });

  it('logout still signs out locally when the adapter fails; a guest gets no "signed out" notice', async () => {
    const { store, useCases } = setup(fakeApi({ logout: () => Promise.reject(new Error('offline')) }));
    await useCases.restoreSession();
    await useCases.logout();
    expect(store.getState()).toMatchObject({ status: 'guest', notice: null });
    await useCases.startDemoSession();
    await useCases.logout();
    expect(store.getState()).toMatchObject({ status: 'guest', notice: 'signed-out' });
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
    const { store, useCases } = setup(fakeApi({ login: async () => ({ ok: true, value: sessionFor('Олена', EMAIL, 40 * 24 * 60 * 60 * 1000) }) }), { timers: clock.timers });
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
