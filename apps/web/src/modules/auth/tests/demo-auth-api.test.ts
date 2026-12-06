import { describe, expect, it, vi } from 'vitest';
import type { CodeDelivery } from '../application/ports/auth-api.port';
import type { Email } from '../domain/credentials';
import { createDemoAuthApi, DEMO_ACCOUNT, DEMO_SESSION_KEY, type DemoAuthOptions } from '../infrastructure/demo';
import { describeAuthApiContract } from './auth-api.contract';

/** A storage that records every write — to prove what is (and is not) kept. */
function recordingStorage() {
  const values = new Map<string, string>();
  const writes: string[] = [];
  return {
    values,
    writes,
    get: (key: string) => values.get(key) ?? null,
    set: (key: string, value: string) => {
      writes.push(value);
      values.set(key, value);
    },
    remove: (key: string) => {
      values.delete(key);
    },
  };
}

const demoCode = async (delivery: CodeDelivery) => {
  if (delivery.channel !== 'demo') throw new Error('the demo adapter delivers on screen');
  return delivery.code;
};

describeAuthApiContract('demo adapter', () => {
  const storage = recordingStorage();
  const create = () => createDemoAuthApi({ storage });
  const api = create();
  return {
    api,
    // A reload keeps sessionStorage but loses the adapter's memory.
    restart: create,
    account: { email: DEMO_ACCOUNT.email as Email, password: 'any password at all' },
    codeOf: demoCode,
    corruptStoredSession: () => storage.values.set(DEMO_SESSION_KEY, '{"v":1,"kind":"demo","user":'),
  };
});

const SECRET = 'my secret passphrase';

function demo(overrides: Partial<DemoAuthOptions> = {}) {
  const storage = recordingStorage();
  let now = new Date('2026-12-03T10:00:00.000Z');
  const api = createDemoAuthApi({ storage, now: () => now, createCode: () => '424242', createId: () => 'demo-u1', ...overrides });
  return { api, storage, setNow: (date: string) => (now = new Date(date)) };
}

describe('DemoAuthAdapter', () => {
  it('keeps only the non-secret demo marker and a minimal profile in storage — never a password or a code', async () => {
    const { api, storage } = demo();
    const registered = await api.register({ displayName: 'Олена', email: 'olena@example.com' as Email, handle: null, password: SECRET });
    expect(registered).toEqual({ ok: true, value: { channel: 'demo', code: '424242' } });
    expect(storage.writes).toEqual([]);
    await api.verify({ email: 'olena@example.com' as Email, code: '424242' });
    await api.login({ email: 'olena@example.com' as Email, password: SECRET });
    await api.requestPasswordReset('olena@example.com' as Email);
    await api.resetPassword({ email: 'olena@example.com' as Email, code: '424242', password: `${SECRET} 2` });
    expect(storage.writes.length).toBe(2);
    for (const written of storage.writes) {
      expect(written).not.toContain(SECRET);
      expect(written).not.toContain('424242');
      expect(Object.keys(JSON.parse(written))).toEqual(['v', 'kind', 'user', 'startedAt', 'expiresAt']);
      expect(Object.keys(JSON.parse(written).user)).toEqual(['id', 'displayName', 'email']);
    }
  });

  it('never logs a password', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) => vi.spyOn(console, method).mockImplementation(() => {}));
    const { api } = demo();
    await api.login({ email: DEMO_ACCOUNT.email as Email, password: SECRET });
    await api.register({ displayName: 'Олена', email: 'olena@example.com' as Email, handle: null, password: SECRET });
    for (const spy of spies) expect(JSON.stringify(spy.mock.calls)).not.toContain(SECRET);
  });

  it('the demo session: the demo account, without credentials', async () => {
    const { api } = demo();
    const session = await api.startDemoSession?.();
    expect(session).toMatchObject({ kind: 'demo', user: { id: 'demo-user', displayName: 'Демо-користувач', email: 'demo@riftroom.example', initials: 'Д' } });
    expect(session?.expiresAt).toBe('2026-12-03T18:00:00.000Z');
  });

  it('an expired stored session is discarded as expired; an unknown version or kind as invalid', async () => {
    const { api, storage, setNow } = demo();
    await api.login({ email: DEMO_ACCOUNT.email as Email, password: 'x' });
    setNow('2026-12-03T18:00:00.000Z');
    await expect(api.restoreSession()).resolves.toEqual({ kind: 'expired' });
    expect(storage.values.has(DEMO_SESSION_KEY)).toBe(false);

    for (const record of [
      { v: 2, kind: 'demo', user: { id: 'u', displayName: 'Олена', email: 'o@example.com' }, startedAt: 'x', expiresAt: 'y' },
      { v: 1, kind: 'account', user: { id: 'u', displayName: 'Олена', email: 'o@example.com' }, startedAt: 'x', expiresAt: 'y' },
      { v: 1, kind: 'demo', user: { id: 'bad id!', displayName: 'Олена', email: 'o@example.com' }, startedAt: '2026-12-03T10:00:00.000Z', expiresAt: '2026-12-04T10:00:00.000Z' },
      { v: 1, kind: 'demo', user: { id: 'u', displayName: 'Олена', email: 'o@example.com' }, startedAt: 'not a date', expiresAt: 'never' },
      'a string',
      null,
    ]) {
      storage.values.set(DEMO_SESSION_KEY, JSON.stringify(record));
      await expect(api.restoreSession()).resolves.toEqual({ kind: 'invalid' });
      expect(storage.values.has(DEMO_SESSION_KEY)).toBe(false);
    }
  });

  it('a restored profile can sign in again after logging out in the same tab', async () => {
    const storage = recordingStorage();
    const first = createDemoAuthApi({ storage, createCode: () => '424242' });
    await first.register({ displayName: 'Олена', email: 'olena@example.com' as Email, handle: null, password: SECRET });
    await first.verify({ email: 'olena@example.com' as Email, code: '424242' });
    const reloaded = createDemoAuthApi({ storage });
    expect((await reloaded.restoreSession()).kind).toBe('restored');
    await reloaded.logout();
    expect((await reloaded.login({ email: 'olena@example.com' as Email, password: 'whatever' })).ok).toBe(true);
  });

  it('codes expire after their lifetime and after five wrong attempts', async () => {
    const { api, setNow } = demo({ codeLifetimeMs: 60_000 });
    const address = 'olena@example.com' as Email;
    await api.register({ displayName: 'Олена', email: address, handle: null, password: SECRET });
    setNow('2026-12-03T10:01:00.000Z');
    await expect(api.verify({ email: address, code: '424242' })).resolves.toEqual({ ok: false, error: 'code-expired' });
    await expect(api.verify({ email: address, code: '424242' })).resolves.toEqual({ ok: false, error: 'no-pending-verification' });

    await api.requestPasswordReset(address);
    for (let attempt = 1; attempt < 5; attempt += 1) {
      await expect(api.resetPassword({ email: address, code: '000000', password: SECRET })).resolves.toEqual({ ok: false, error: 'invalid-code' });
    }
    await expect(api.resetPassword({ email: address, code: '000000', password: SECRET })).resolves.toEqual({ ok: false, error: 'code-expired' });
    await expect(api.resetPassword({ email: address, code: '424242', password: SECRET })).resolves.toEqual({ ok: false, error: 'no-pending-reset' });
  });

  it('waits its latency, and a cancellation during it rejects with AbortError', async () => {
    vi.useFakeTimers();
    try {
      const { api } = demo({ latencyMs: 300 });
      const controller = new AbortController();
      const pending = api.login({ email: DEMO_ACCOUNT.email as Email, password: 'x' }, { signal: controller.signal });
      const settled = vi.fn();
      void pending.then(settled, settled);
      await vi.advanceTimersByTimeAsync(299);
      expect(settled).not.toHaveBeenCalled();
      controller.abort();
      await expect(pending).rejects.toMatchObject({ name: 'AbortError' });

      const done = api.login({ email: DEMO_ACCOUNT.email as Email, password: 'x' });
      await vi.advanceTimersByTimeAsync(300);
      expect((await done).ok).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('generates six-digit codes by default', async () => {
    const api = createDemoAuthApi({ storage: recordingStorage() });
    for (let index = 0; index < 20; index += 1) {
      const delivery = await api.requestPasswordReset(`p${index}@example.com` as Email);
      expect(delivery.ok && delivery.value.channel === 'demo' && delivery.value.code).toMatch(/^\d{6}$/);
    }
  });
});
