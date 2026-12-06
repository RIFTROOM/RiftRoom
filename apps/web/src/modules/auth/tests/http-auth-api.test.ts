import { AUTH_ROUTES, RESET_PASSWORD_PAGE, RESET_PASSWORD_TOKEN_PARAMETER, VERIFY_EMAIL_PAGE, VERIFY_EMAIL_TOKEN_PARAMETER } from '@riftroom/contracts';
import { describe, expect, it } from 'vitest';
import { SessionEndedError } from '../application/ports/auth-api.port';
import type { Email } from '../domain/credentials';
import { LINK_TOKEN_PARAMETER } from '../domain/link-token';
import { DEFAULT_RETURN_TO, sanitizeReturnTo } from '../domain/return-to';
import { createHttpAuthApi, UnexpectedAuthResponseError } from '../infrastructure/http';

const EMAIL = 'olena@example.com' as Email;
const PASSWORD = 'correct horse battery';
const TOKEN = 'A'.repeat(43);
const USER = { id: '6f1c2a54-9d0e-4b8a-a7c1-2f3e4d5c6b7a', handle: 'olena', displayName: 'Олена' };
const SESSION_ID = '0b7e7d5e-1c2d-4e3f-8a9b-0c1d2e3f4a5b';

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

const reply = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const apiError = (status: number, code: string) => reply(status, { error: { code, message: 'x' } });

/** A fake fetch answering by "METHOD path"; every call is recorded. */
function fakeFetch(routes: Record<string, Response | (() => Response) | Array<Response | (() => Response)>>) {
  const calls: Call[] = [];
  const queues = new Map(Object.entries(routes).map(([key, value]) => [key, Array.isArray(value) ? [...value] : [value]]));
  const fetch = async (url: string, init: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    const queue = queues.get(`${init.method} ${url}`);
    const next = queue && (queue.length > 1 ? queue.shift() : queue[0]);
    if (!next) throw new Error(`unexpected call ${init.method} ${url}`);
    return typeof next === 'function' ? next() : next.clone();
  };
  return { fetch, calls };
}

const login = (answer: Response) => createHttpAuthApi({ fetch: fakeFetch({ [`POST ${AUTH_ROUTES.login}`]: answer }).fetch }).login({ email: EMAIL, password: PASSWORD });
const authenticated = () => reply(200, { status: 'authenticated', user: USER });

describe('createHttpAuthApi (Stage 6.7) — the AuthApiPort over same-origin /api', () => {
  it('reads the session from GET /api/auth/session: the three server states, nothing else', async () => {
    for (const [answer, expected] of [
      [reply(200, { status: 'anonymous' }), { kind: 'none' }],
      [reply(200, { status: 'verification_required' }), { kind: 'verification-required' }],
    ] as const) {
      const { fetch } = fakeFetch({ [`GET ${AUTH_ROUTES.session}`]: answer });
      await expect(createHttpAuthApi({ fetch }).restoreSession()).resolves.toEqual(expected);
    }
    const { fetch, calls } = fakeFetch({ [`GET ${AUTH_ROUTES.session}`]: authenticated() });
    const restored = await createHttpAuthApi({ fetch }).restoreSession();
    expect(restored).toEqual({
      kind: 'restored',
      session: { kind: 'account', startedAt: null, expiresAt: null, user: { id: USER.id, handle: 'olena', displayName: 'Олена', email: null, initials: 'О', emailVerified: true } },
    });
    // Same origin, the cookie by the browser, never cached, no redirects followed.
    expect(calls[0]?.init).toMatchObject({ method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
    expect(calls[0]?.init.body).toBeUndefined();
  });

  it.each([
    ['503', apiError(503, 'SERVICE_UNAVAILABLE')],
    ['500', apiError(500, 'INTERNAL')],
    ['401 (not a state of this route)', apiError(401, 'UNAUTHENTICATED')],
    ['an extra field', reply(200, { status: 'authenticated', user: { ...USER, email: EMAIL } })],
    ['an unknown status', reply(200, { status: 'maybe' })],
    ['not JSON', new Response('<html>', { status: 200 })],
  ])('an answer outside the contract (%s) rejects — never "no session"', async (_name, answer) => {
    const { fetch } = fakeFetch({ [`GET ${AUTH_ROUTES.session}`]: answer });
    await expect(createHttpAuthApi({ fetch }).restoreSession()).rejects.toBeInstanceOf(UnexpectedAuthResponseError);
  });

  it('a network failure or a cancellation rejects as it is', async () => {
    const offline = createHttpAuthApi({ fetch: () => Promise.reject(new TypeError('Failed to fetch')) });
    await expect(offline.restoreSession()).rejects.toBeInstanceOf(TypeError);
    const aborted = createHttpAuthApi({ fetch: () => Promise.reject(new DOMException('x', 'AbortError')) });
    await expect(aborted.login({ email: EMAIL, password: PASSWORD })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('login: the password in the JSON body only, then who it is from the session state', async () => {
    const { fetch, calls } = fakeFetch({ [`POST ${AUTH_ROUTES.login}`]: reply(200, { status: 'authenticated' }), [`GET ${AUTH_ROUTES.session}`]: authenticated() });
    const signal = new AbortController().signal;
    const result = await createHttpAuthApi({ fetch }).login({ email: EMAIL, password: PASSWORD }, { signal });
    expect(result.ok && result.value.kind === 'authenticated' && result.value.session.user.handle).toBe('olena');
    expect(calls.map((call) => `${call.init.method} ${call.url}`)).toEqual([`POST ${AUTH_ROUTES.login}`, `GET ${AUTH_ROUTES.session}`]);
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ email: EMAIL, password: PASSWORD });
    expect(calls[0]?.init.signal).toBe(signal);
    for (const call of calls) expect(call.url).not.toContain(PASSWORD);
  });

  it('login: unverified, refused, rate limited, unavailable', async () => {
    await expect(login(reply(200, { status: 'verification_required' }))).resolves.toEqual({ ok: true, value: { kind: 'verification-required' } });
    await expect(login(apiError(401, 'INVALID_CREDENTIALS'))).resolves.toEqual({ ok: false, error: 'invalid-credentials' });
    await expect(login(apiError(429, 'RATE_LIMITED'))).resolves.toEqual({ ok: false, error: 'rate-limited' });
    await expect(login(apiError(503, 'SERVICE_UNAVAILABLE'))).rejects.toBeInstanceOf(UnexpectedAuthResponseError);
  });

  it('login whose cookie the next read does not find is not a success', async () => {
    const { fetch } = fakeFetch({ [`POST ${AUTH_ROUTES.login}`]: reply(200, { status: 'authenticated' }), [`GET ${AUTH_ROUTES.session}`]: reply(200, { status: 'anonymous' }) });
    await expect(createHttpAuthApi({ fetch }).login({ email: EMAIL, password: PASSWORD })).rejects.toBeInstanceOf(UnexpectedAuthResponseError);
  });

  it('register: neutral 202, server field refusals mapped to fields, rate limit', async () => {
    const input = { displayName: 'Олена', handle: 'olena', email: EMAIL, password: PASSWORD };
    const register = (answer: Response) => {
      const fake = fakeFetch({ [`POST ${AUTH_ROUTES.register}`]: answer });
      return { fake, result: createHttpAuthApi({ fetch: fake.fetch }).register(input) };
    };
    const accepted = register(reply(202, { status: 'accepted' }));
    await expect(accepted.result).resolves.toEqual({ ok: true, value: { channel: 'email', destination: EMAIL } });
    expect(JSON.parse(String(accepted.fake.calls[0]?.init.body))).toEqual({ email: EMAIL, handle: 'olena', displayName: 'Олена', password: PASSWORD });
    await expect(register(apiError(409, 'HANDLE_TAKEN')).result).resolves.toEqual({ ok: false, error: { fields: { handle: 'handle-taken' } } });
    await expect(register(apiError(400, 'PASSWORD_TOO_COMMON')).result).resolves.toEqual({ ok: false, error: { fields: { password: 'password-too-common' } } });
    await expect(register(apiError(429, 'RATE_LIMITED')).result).resolves.toEqual({ ok: false, error: 'rate-limited' });
    await expect(register(reply(202, { status: 'accepted', extra: 1 })).result).rejects.toBeInstanceOf(UnexpectedAuthResponseError);
  });

  it('resend and forgot: the same neutral answer; 429 is a result, 503 rejects', async () => {
    for (const [route, call] of [
      [AUTH_ROUTES.resendVerification, (api: ReturnType<typeof createHttpAuthApi>) => api.resendVerification!(EMAIL)],
      [AUTH_ROUTES.forgotPassword, (api: ReturnType<typeof createHttpAuthApi>) => api.requestPasswordReset(EMAIL)],
    ] as const) {
      const ok = fakeFetch({ [`POST ${route}`]: reply(202, { status: 'accepted' }) });
      await expect(call(createHttpAuthApi({ fetch: ok.fetch }))).resolves.toEqual({ ok: true, value: { channel: 'email', destination: EMAIL } });
      expect(JSON.parse(String(ok.calls[0]?.init.body))).toEqual({ email: EMAIL });
      await expect(call(createHttpAuthApi({ fetch: fakeFetch({ [`POST ${route}`]: apiError(429, 'RATE_LIMITED') }).fetch }))).resolves.toEqual({ ok: false, error: 'rate-limited' });
      await expect(call(createHttpAuthApi({ fetch: fakeFetch({ [`POST ${route}`]: apiError(503, 'SERVICE_UNAVAILABLE') }).fetch }))).rejects.toBeInstanceOf(UnexpectedAuthResponseError);
    }
  });

  it('confirmEmail and resetPasswordWithLink: the token in the body only; a bad link is "invalid-link"', async () => {
    const verify = fakeFetch({ [`POST ${AUTH_ROUTES.verifyEmail}`]: [reply(200, { status: 'verified' }), apiError(400, 'INVALID_VERIFICATION_TOKEN')] });
    const api = createHttpAuthApi({ fetch: verify.fetch });
    await expect(api.confirmEmail!(TOKEN)).resolves.toEqual({ ok: true, value: null });
    await expect(api.confirmEmail!(TOKEN)).resolves.toEqual({ ok: false, error: 'invalid-link' });
    expect(JSON.parse(String(verify.calls[0]?.init.body))).toEqual({ token: TOKEN });

    const reset = fakeFetch({
      [`POST ${AUTH_ROUTES.resetPassword}`]: [reply(200, { status: 'password_reset' }), apiError(400, 'INVALID_RESET_TOKEN'), apiError(400, 'PASSWORD_TOO_COMMON'), apiError(503, 'SERVICE_UNAVAILABLE')],
    });
    const resetApi = createHttpAuthApi({ fetch: reset.fetch });
    const input = { token: TOKEN, password: PASSWORD };
    await expect(resetApi.resetPasswordWithLink!(input)).resolves.toEqual({ ok: true, value: null });
    await expect(resetApi.resetPasswordWithLink!(input)).resolves.toEqual({ ok: false, error: 'invalid-link' });
    await expect(resetApi.resetPasswordWithLink!(input)).resolves.toEqual({ ok: false, error: { fields: { password: 'password-too-common' } } });
    await expect(resetApi.resetPasswordWithLink!(input)).rejects.toBeInstanceOf(UnexpectedAuthResponseError);
    for (const call of [...verify.calls, ...reset.calls]) {
      expect(call.url).not.toContain(TOKEN);
      expect(call.url).not.toContain(PASSWORD);
    }
  });

  it('logout succeeds on 204 only — a 503 rejects (the session may still work)', async () => {
    const { fetch, calls } = fakeFetch({ [`POST ${AUTH_ROUTES.logout}`]: [reply(204), apiError(503, 'SERVICE_UNAVAILABLE')] });
    const api = createHttpAuthApi({ fetch });
    await expect(api.logout()).resolves.toBeUndefined();
    await expect(api.logout()).rejects.toBeInstanceOf(UnexpectedAuthResponseError);
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({});
  });

  it('sessions: list, revoke another, revoke the others; a 401 is SessionEndedError', async () => {
    const summary = { id: SESSION_ID, current: false, createdAt: '2026-12-01T10:00:00.000Z', lastSeenAt: '2026-12-02T10:00:00.000Z', device: { kind: 'desktop', os: 'macOS', browser: 'Firefox' } };
    const { fetch, calls } = fakeFetch({
      [`GET ${AUTH_ROUTES.sessions}`]: [reply(200, { sessions: [summary], truncated: false }), apiError(401, 'UNAUTHENTICATED')],
      [`POST ${AUTH_ROUTES.revokeSession}`]: [reply(204), apiError(503, 'SERVICE_UNAVAILABLE')],
      [`POST ${AUTH_ROUTES.revokeOtherSessions}`]: reply(200, { revoked: 2 }),
    });
    const sessions = createHttpAuthApi({ fetch }).sessions!;
    await expect(sessions.list()).resolves.toEqual({ sessions: [summary], truncated: false });
    await expect(sessions.list()).rejects.toBeInstanceOf(SessionEndedError);
    await expect(sessions.revoke(SESSION_ID)).resolves.toBeUndefined();
    await expect(sessions.revoke(SESSION_ID)).rejects.toBeInstanceOf(UnexpectedAuthResponseError);
    await expect(sessions.revokeOthers()).resolves.toBe(2);
    expect(JSON.parse(String(calls.find((call) => call.url === AUTH_ROUTES.revokeSession)?.init.body))).toEqual({ sessionId: SESSION_ID });
  });

  it('confirmation by a code is the demo’s: the account adapter never calls the API for it', async () => {
    const { fetch, calls } = fakeFetch({});
    const api = createHttpAuthApi({ fetch });
    expect(api.mode).toBe('account');
    expect(api.startDemoSession).toBeUndefined();
    await expect(api.verify({ email: EMAIL, code: '123456' })).resolves.toEqual({ ok: false, error: 'no-pending-verification' });
    await expect(api.resetPassword({ email: EMAIL, code: '123456', password: PASSWORD })).resolves.toEqual({ ok: false, error: 'no-pending-reset' });
    expect(calls).toEqual([]);
  });

  it('the link pages and their fragment parameter are the contract’s', () => {
    expect(LINK_TOKEN_PARAMETER).toBe(VERIFY_EMAIL_TOKEN_PARAMETER);
    expect(LINK_TOKEN_PARAMETER).toBe(RESET_PASSWORD_TOKEN_PARAMETER);
    // Auth pages are never a place to come back to after signing in.
    expect(sanitizeReturnTo(VERIFY_EMAIL_PAGE)).toBe(DEFAULT_RETURN_TO);
    expect(sanitizeReturnTo(RESET_PASSWORD_PAGE)).toBe(DEFAULT_RETURN_TO);
  });
});
