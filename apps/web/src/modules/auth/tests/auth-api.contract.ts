// Contract of AuthApiPort (rule L7): every adapter — the demo one today, the HTTP one with Stage 6 —
// must pass this suite, so swapping adapters changes nothing above the port. Test-only code.
import { describe, expect, it } from 'vitest';
import type { AuthApiPort, CodeDelivery } from '../application/ports/auth-api.port';
import { parseEmail, type Email } from '../domain/credentials';
import { isExpired } from '../domain/session';

export interface AuthApiContractSetup {
  /** A fresh adapter; `restart()` simulates a reload: a new adapter over the same session storage. */
  readonly api: AuthApiPort;
  readonly restart: () => AuthApiPort;
  /** An existing account the adapter accepts. */
  readonly account: { readonly email: Email; readonly password: string };
  /** The code a delivery carries to the user (demo: on the delivery; HTTP: a test mailbox). */
  readonly codeOf: (delivery: CodeDelivery, email: Email) => Promise<string>;
  /** Puts unreadable data where the session is kept. */
  readonly corruptStoredSession: () => void;
}

const email = (raw: string): Email => {
  const parsed = parseEmail(raw);
  if (!parsed.ok) throw new Error(`fixture: ${raw}`);
  return parsed.value;
};

const NEW_PASSWORD = 'correct horse battery';
const otherCode = (code: string) => (code === '000000' ? '111111' : '000000');

export function describeAuthApiContract(name: string, setup: () => AuthApiContractSetup) {
  describe(`AuthApiPort contract — ${name}`, () => {
    it('without a stored session, restore finds none', async () => {
      await expect(setup().api.restoreSession()).resolves.toEqual({ kind: 'none' });
    });

    it('signs an existing account in: a valid, unexpired session with the public profile only', async () => {
      const { api, account } = setup();
      const result = await api.login(account);
      if (!result.ok || result.value.kind !== 'authenticated') throw new Error('login refused');
      const session = result.value.session;
      expect(session.user.email).toBe(account.email);
      expect(session.user.displayName.trim()).not.toBe('');
      expect(session.user.initials).not.toBe('');
      expect(isExpired(session, new Date())).toBe(false);
      expect(JSON.stringify(session)).not.toContain(account.password);
    });

    it('refuses an unknown account with invalid-credentials (one code: nothing says which part was wrong)', async () => {
      await expect(setup().api.login({ email: email('nobody-here@example.com'), password: 'whatever1' })).resolves.toEqual({ ok: false, error: 'invalid-credentials' });
    });

    it('the session survives a reload and ends with logout (idempotent)', async () => {
      const { api, account, restart } = setup();
      const login = await api.login(account);
      if (!login.ok || login.value.kind !== 'authenticated') throw new Error('fixture');
      const restored = await restart().restoreSession();
      expect(restored).toEqual({ kind: 'restored', session: login.value.session });
      await api.logout();
      await api.logout();
      await expect(restart().restoreSession()).resolves.toEqual({ kind: 'none' });
    });

    it('discards an unreadable stored session as invalid', async () => {
      const { api, account, corruptStoredSession, restart } = setup();
      await api.login(account);
      corruptStoredSession();
      const next = restart();
      await expect(next.restoreSession()).resolves.toEqual({ kind: 'invalid' });
      await expect(next.restoreSession()).resolves.toEqual({ kind: 'none' });
    });

    it('registration: no session until the code is confirmed; a wrong code is refused; the right one signs in', async () => {
      const { api, codeOf, restart } = setup();
      const address = email('new-person@example.com');
      const registered = await api.register({ displayName: 'Нова Людина', email: address, handle: null, password: NEW_PASSWORD });
      if (!registered.ok) throw new Error(`register refused: ${registered.error}`);
      await expect(restart().restoreSession()).resolves.toEqual({ kind: 'none' });
      const code = await codeOf(registered.value, address);
      await expect(api.verify({ email: address, code: otherCode(code) })).resolves.toEqual({ ok: false, error: 'invalid-code' });
      const verified = await api.verify({ email: address, code });
      if (!verified.ok) throw new Error(`verify refused: ${verified.error}`);
      expect(verified.value.user).toMatchObject({ email: address, displayName: 'Нова Людина', initials: 'НЛ', emailVerified: true });
      // Used up: the same code does not work twice.
      await expect(api.verify({ email: address, code })).resolves.toEqual({ ok: false, error: 'no-pending-verification' });
      // And the new account can sign in again.
      await api.logout();
      expect((await api.login({ email: address, password: NEW_PASSWORD })).ok).toBe(true);
    });

    it('refuses to register an address that has an account', async () => {
      const { api, account } = setup();
      await expect(api.register({ displayName: 'Двійник', email: account.email, handle: null, password: NEW_PASSWORD })).resolves.toEqual({ ok: false, error: 'email-taken' });
    });

    it('verify without a registration → no-pending-verification', async () => {
      await expect(setup().api.verify({ email: email('never@example.com'), code: '123456' })).resolves.toEqual({ ok: false, error: 'no-pending-verification' });
    });

    it('password reset: the same answer for any address; the code, used once, resets', async () => {
      const { api, account, codeOf } = setup();
      const unknown = await api.requestPasswordReset(email('nobody-here@example.com'));
      const known = await api.requestPasswordReset(account.email);
      if (!unknown.ok || !known.ok) throw new Error('fixture');
      expect(unknown.value.channel).toBe(known.value.channel);
      const code = await codeOf(known.value, account.email);
      await expect(api.resetPassword({ email: account.email, code: otherCode(code), password: NEW_PASSWORD })).resolves.toEqual({ ok: false, error: 'invalid-code' });
      await expect(api.resetPassword({ email: account.email, code, password: NEW_PASSWORD })).resolves.toEqual({ ok: true, value: null });
      await expect(api.resetPassword({ email: account.email, code, password: NEW_PASSWORD })).resolves.toEqual({ ok: false, error: 'no-pending-reset' });
    });

    it('a cancelled call rejects with an AbortError and leaves no session', async () => {
      const { api, account, restart } = setup();
      const controller = new AbortController();
      controller.abort();
      await expect(api.login(account, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
      await expect(restart().restoreSession()).resolves.toEqual({ kind: 'none' });
    });

    it('returns copies: mutating a session does not change what is restored', async () => {
      const { api, account, restart } = setup();
      const login = await api.login(account);
      if (!login.ok || login.value.kind !== 'authenticated') throw new Error('fixture');
      (login.value.session.user as { displayName: string }).displayName = 'changed';
      const restored = await restart().restoreSession();
      expect(restored.kind === 'restored' && restored.session.user.displayName).not.toBe('changed');
    });
  });
}
