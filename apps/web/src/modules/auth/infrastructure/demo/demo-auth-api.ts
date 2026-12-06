import type { AuthApiPort, AuthCallOptions, CodeDelivery, RestoredSession } from '../../application/ports/auth-api.port';
import { CODE_LENGTH, type Email } from '../../domain/credentials';
import { fail, ok } from '../../domain/result';
import { createAuthUser, createSession, isExpired, type AuthSession, type AuthUser } from '../../domain/session';

/**
 * Where the demo session marker is kept — in the app: this tab's `sessionStorage` (MVP.md), handed in
 * by the composition root. Structural, so the module does not depend on `platform/` (rule F4).
 */
export interface DemoSessionStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export interface DemoAuthOptions {
  readonly storage: DemoSessionStorage;
  /** Simulated latency of every call, so loading states are real (0 in tests). */
  readonly latencyMs?: number;
  readonly now?: () => Date;
  /** Source of confirmation codes (tests pin it). */
  readonly createCode?: () => string;
  readonly createId?: () => string;
  /** How long a demo session lives (default 8 h); the tab closing ends it anyway. */
  readonly sessionLifetimeMs?: number;
  /** How long a confirmation code is valid (default 15 min). */
  readonly codeLifetimeMs?: number;
}

/** Key in the storage (the app's storage adds its `riftroom:` namespace). */
export const DEMO_SESSION_KEY = 'auth.demo-session';
const RECORD_VERSION = 1;
const MAX_CODE_ATTEMPTS = 5;

/** The account "Увійти в деморежим" signs into. A reserved `.example` domain: nobody's real address. */
export const DEMO_ACCOUNT = { id: 'demo-user', displayName: 'Демо-користувач', email: 'demo@riftroom.example' } as const;

/**
 * What is stored about a demo session — the non-secret marker and the minimal demo profile (MVP.md):
 * no password, no token, no code. Deliberately small and versioned; anything else is discarded.
 */
interface StoredSession {
  readonly v: typeof RECORD_VERSION;
  readonly kind: 'demo';
  readonly user: { readonly id: string; readonly displayName: string; readonly email: string };
  readonly startedAt: string;
  readonly expiresAt: string;
}

interface Account {
  readonly id: string;
  readonly displayName: string;
}

interface PendingCode {
  readonly code: string;
  readonly expiresAt: number;
  attempts: number;
}

function abortError(): DOMException {
  return new DOMException('The demo auth call was cancelled.', 'AbortError');
}

function wait(ms: number, signal: AbortSignal | undefined): Promise<void> {
  if (signal?.aborted) return Promise.reject(abortError());
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function randomCode(): string {
  const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
  return String(value % 10 ** CODE_LENGTH).padStart(CODE_LENGTH, '0');
}

function parseStored(raw: string): StoredSession | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Partial<StoredSession>;
  const user = record.user as Partial<StoredSession['user']> | undefined;
  if (record.v !== RECORD_VERSION || record.kind !== 'demo' || typeof user !== 'object' || user === null) return null;
  if (typeof user.id !== 'string' || typeof user.displayName !== 'string' || typeof user.email !== 'string') return null;
  if (typeof record.startedAt !== 'string' || typeof record.expiresAt !== 'string') return null;
  return { v: RECORD_VERSION, kind: 'demo', user: { id: user.id, displayName: user.displayName, email: user.email }, startedAt: record.startedAt, expiresAt: record.expiresAt };
}

/**
 * DemoAuthAdapter — the AuthApiPort without a server (MVP.md, Stage 4.6). Wired only by
 * `app/composition/adapters.demo.ts` in the demo build (rule F9).
 *
 * What it is: a LOCAL demo profile. It is not authentication. Passwords are received (the port is the
 * real one) and immediately forgotten — never stored, compared, logged or sent; so the demo cannot
 * tell a right password from a wrong one, and the screens say so. Accounts (the demo account and
 * those registered here) live in memory; only the current session's marker and minimal profile are
 * written to `sessionStorage`, so a reload of the tab keeps the session and closing the tab ends it.
 * Confirmation codes are generated here and returned as a `demo` delivery — no email is sent.
 */
export function createDemoAuthApi({
  storage,
  latencyMs = 0,
  now = () => new Date(),
  createCode = randomCode,
  createId = () => `demo-${crypto.randomUUID()}`,
  sessionLifetimeMs = 8 * 60 * 60 * 1000,
  codeLifetimeMs = 15 * 60 * 1000,
}: DemoAuthOptions): AuthApiPort {
  const accounts = new Map<string, Account>([[DEMO_ACCOUNT.email, { id: DEMO_ACCOUNT.id, displayName: DEMO_ACCOUNT.displayName }]]);
  const registrations = new Map<string, PendingCode & { readonly displayName: string }>();
  const resets = new Map<string, PendingCode>();

  const latency = (options?: AuthCallOptions) => wait(latencyMs, options?.signal);

  function userOf(email: string, account: Account): AuthUser {
    const user = createAuthUser({ id: account.id, displayName: account.displayName, email, emailVerified: true });
    if (!user.ok) throw new Error('RIFTROOM demo auth: invalid demo account.');
    return user.value;
  }

  function startSession(user: AuthUser): AuthSession {
    const session = createSession(user, 'demo', now(), sessionLifetimeMs);
    const record: StoredSession = {
      v: RECORD_VERSION,
      kind: 'demo',
      user: { id: user.id, displayName: user.displayName, email: user.email ?? '' },
      startedAt: session.startedAt,
      expiresAt: session.expiresAt,
    };
    storage.set(DEMO_SESSION_KEY, JSON.stringify(record));
    return structuredClone(session);
  }

  function newCode(): PendingCode {
    return { code: createCode(), expiresAt: now().getTime() + codeLifetimeMs, attempts: 0 };
  }

  /** Checks a code against a pending one; too many wrong attempts expire it. */
  function check(pending: PendingCode, code: string): 'ok' | 'invalid-code' | 'code-expired' {
    if (now().getTime() >= pending.expiresAt || pending.attempts >= MAX_CODE_ATTEMPTS) return 'code-expired';
    if (pending.code === code) return 'ok';
    pending.attempts += 1;
    return pending.attempts >= MAX_CODE_ATTEMPTS ? 'code-expired' : 'invalid-code';
  }

  const demoDelivery = (pending: PendingCode): CodeDelivery => ({ channel: 'demo', code: pending.code });

  return {
    mode: 'demo',

    async restoreSession(): Promise<RestoredSession> {
      const raw = storage.get(DEMO_SESSION_KEY);
      if (raw === null) return { kind: 'none' };
      const record = parseStored(raw);
      const user = record ? createAuthUser({ ...record.user, emailVerified: true }) : null;
      if (!record || !user?.ok) {
        storage.remove(DEMO_SESSION_KEY);
        return { kind: 'invalid' };
      }
      const session: AuthSession = { user: user.value, kind: 'demo', startedAt: record.startedAt, expiresAt: record.expiresAt };
      if (Number.isNaN(Date.parse(record.startedAt)) || isExpired(session, now())) {
        storage.remove(DEMO_SESSION_KEY);
        return Number.isNaN(Date.parse(record.startedAt)) || Number.isNaN(Date.parse(record.expiresAt)) ? { kind: 'invalid' } : { kind: 'expired' };
      }
      // The restored profile can sign in again after a logout in this tab.
      accounts.set(record.user.email.trim().toLowerCase(), { id: user.value.id, displayName: user.value.displayName });
      return { kind: 'restored', session };
    },

    async login({ email }, options) {
      // The password is deliberately not read: the demo keeps no passwords, so it cannot check one.
      await latency(options);
      const account = accounts.get(email);
      if (!account) return fail('invalid-credentials');
      return ok({ kind: 'authenticated', session: startSession(userOf(email, account)) });
    },

    async startDemoSession(options) {
      await latency(options);
      return startSession(userOf(DEMO_ACCOUNT.email, { id: DEMO_ACCOUNT.id, displayName: DEMO_ACCOUNT.displayName }));
    },

    async register({ displayName, email }, options) {
      await latency(options);
      if (accounts.has(email)) return fail('email-taken');
      const pending = { ...newCode(), displayName };
      registrations.set(email, pending);
      return ok(demoDelivery(pending));
    },

    async verify({ email, code }, options) {
      await latency(options);
      const pending = registrations.get(email);
      if (!pending) return fail('no-pending-verification');
      const checked = check(pending, code);
      if (checked === 'code-expired') registrations.delete(email);
      if (checked !== 'ok') return fail(checked);
      registrations.delete(email);
      const account = { id: createId(), displayName: pending.displayName };
      accounts.set(email, account);
      return ok(startSession(userOf(email, account)));
    },

    async requestPasswordReset(email: Email, options) {
      // The same answer for every address (no enumeration); nothing is sent.
      await latency(options);
      const pending = newCode();
      resets.set(email, pending);
      return ok(demoDelivery(pending));
    },

    async resetPassword({ email, code }, options) {
      // The new password is not read either: there is nothing to update.
      await latency(options);
      const pending = resets.get(email);
      if (!pending) return fail('no-pending-reset');
      const checked = check(pending, code);
      if (checked === 'code-expired') resets.delete(email);
      if (checked !== 'ok') return fail(checked);
      resets.delete(email);
      return ok(null);
    },

    async logout() {
      storage.remove(DEMO_SESSION_KEY);
    },
  };
}
