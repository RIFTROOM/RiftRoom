import {
  AcceptedResponseSchema,
  ApiErrorSchema,
  AUTH_ROUTES,
  LoginResponseSchema,
  PasswordResetResponseSchema,
  RevokeOtherSessionsResponseSchema,
  SessionListResponseSchema,
  SessionStateResponseSchema,
  VerifyEmailResponseSchema,
  type ErrorCode,
} from '@riftroom/contracts';
import { SessionEndedError, type AuthApiPort, type AuthCallOptions, type FieldRejection, type RestoredSession, type SessionListing } from '../../application/ports/auth-api.port';
import type { Email } from '../../domain/credentials';
import type { FieldErrors } from '../../domain/forms';
import { fail, ok, type Result } from '../../domain/result';
import { createAccountSession, createAccountUser } from '../../domain/session';

/** The network as the adapter needs it (structural: the module does not import `platform/`, rule F4). */
export type AuthFetch = (input: string, init: RequestInit) => Promise<Response>;

export interface HttpAuthOptions {
  readonly fetch: AuthFetch;
  /** Empty: same origin (`/api/...`, the Vite proxy in local development). */
  readonly baseUrl?: string;
  /** Local development: where the letters can be read. */
  readonly localMailbox?: string | undefined;
}

/** The API answered something the contract does not allow (a 5xx, an unknown status or body): `unavailable` above. */
export class UnexpectedAuthResponseError extends Error {
  constructor(readonly status: number) {
    super(`Unexpected auth API answer (HTTP ${status}).`);
    this.name = 'UnexpectedAuthResponseError';
  }
}

const REGISTRATION_FIELDS: Partial<Record<ErrorCode, FieldErrors>> = {
  INVALID_EMAIL: { email: 'email-invalid' },
  INVALID_HANDLE: { handle: 'handle-invalid' },
  HANDLE_TAKEN: { handle: 'handle-taken' },
  INVALID_DISPLAY_NAME: { displayName: 'name-invalid' },
  INVALID_PASSWORD: { password: 'password-rejected' },
  PASSWORD_TOO_COMMON: { password: 'password-too-common' },
};

const PASSWORD_FIELDS: Partial<Record<ErrorCode, FieldErrors>> = {
  INVALID_PASSWORD: { password: 'password-rejected' },
  PASSWORD_TOO_COMMON: { password: 'password-too-common' },
};

const rejection = (fields: FieldErrors): FieldRejection => ({ fields });

/** The machine code of an error answer, or null when the body is not an ApiError. */
async function errorCode(response: Response): Promise<ErrorCode | null> {
  try {
    return ApiErrorSchema.parse(await response.json()).error.code;
  } catch {
    return null;
  }
}

async function json<T>(response: Response, schema: { parse(data: unknown): T }): Promise<T> {
  try {
    return schema.parse(await response.json());
  } catch {
    throw new UnexpectedAuthResponseError(response.status);
  }
}

const unexpected = (response: Response) => new UnexpectedAuthResponseError(response.status);

/** 202 `accepted` of the neutral routes: the same answer whatever the address. */
async function accepted(response: Response, email: Email): Promise<Result<{ channel: 'email'; destination: Email }, 'rate-limited'>> {
  if (response.status === 202) {
    await json(response, AcceptedResponseSchema);
    return ok({ channel: 'email', destination: email });
  }
  if ((await errorCode(response)) === 'RATE_LIMITED') return fail('rate-limited');
  throw unexpected(response);
}

/** A route that needs a verified session: 401 means it has ended (the use cases end it here too). */
async function signedInCall(response: Response, status: number): Promise<Response> {
  if (response.status === status) return response;
  if (response.status === 401) throw new SessionEndedError();
  throw unexpected(response);
}

/**
 * The AuthApiPort over the RIFTROOM API (Stage 6.7) — wired only by the local opt-in composition
 * (`app/composition/adapters.local-api.ts`), never in the demo or a production build.
 *
 * - Same-origin `/api` with `credentials: 'same-origin'`: the session is the API's HttpOnly cookie — never seen,
 *   stored or logged here. Nothing is written to any browser storage.
 * - Every answer is checked against the Zod contracts of `@riftroom/contracts`; anything else (a 5xx, an unknown
 *   status, a malformed body) rejects — it is `unavailable` above, never "no session" and never a success.
 * - Passwords and tokens go in JSON bodies only, never in a URL; `cache: 'no-store'`, redirects are not followed.
 * - The state of the session is read from `GET /api/auth/session` only — after sign-in too (the sign-in answer
 *   says no more than its status).
 */
export function createHttpAuthApi({ fetch, baseUrl = '', localMailbox }: HttpAuthOptions): AuthApiPort {
  function call(method: 'GET' | 'POST', path: string, body: unknown, options?: AuthCallOptions): Promise<Response> {
    return fetch(`${baseUrl}${path}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: method === 'POST' ? { Accept: 'application/json', 'Content-Type': 'application/json' } : { Accept: 'application/json' },
      ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
      ...(options?.signal ? { signal: options.signal } : {}),
    });
  }

  async function readSession(options?: AuthCallOptions): Promise<RestoredSession> {
    const response = await call('GET', AUTH_ROUTES.session, undefined, options);
    if (response.status !== 200) throw unexpected(response);
    const state = await json(response, SessionStateResponseSchema);
    if (state.status === 'anonymous') return { kind: 'none' };
    if (state.status === 'verification_required') return { kind: 'verification-required' };
    const user = createAccountUser(state.user);
    if (!user.ok) throw unexpected(response);
    return { kind: 'restored', session: createAccountSession(user.value) };
  }

  const sessions = {
    async list(options?: AuthCallOptions): Promise<SessionListing> {
      const response = await signedInCall(await call('GET', AUTH_ROUTES.sessions, undefined, options), 200);
      const { sessions: items, truncated } = await json(response, SessionListResponseSchema);
      return {
        truncated,
        sessions: items.map(({ id, current, createdAt, lastSeenAt, device }) => ({ id, current, createdAt, lastSeenAt, device: { kind: device.kind, os: device.os, browser: device.browser } })),
      };
    },
    async revoke(sessionId: string, options?: AuthCallOptions): Promise<void> {
      await signedInCall(await call('POST', AUTH_ROUTES.revokeSession, { sessionId }, options), 204);
    },
    async revokeOthers(options?: AuthCallOptions): Promise<number> {
      const response = await signedInCall(await call('POST', AUTH_ROUTES.revokeOtherSessions, {}, options), 200);
      return (await json(response, RevokeOtherSessionsResponseSchema)).revoked;
    },
  };

  return {
    mode: 'account',
    localMailbox,

    restoreSession: readSession,

    async login({ email, password }, options) {
      const response = await call('POST', AUTH_ROUTES.login, { email, password }, options);
      if (response.status === 200) {
        const { status } = await json(response, LoginResponseSchema);
        if (status === 'verification_required') return ok({ kind: 'verification-required' });
        // The answer says only "signed in": who it is comes from the session state of the cookie just set.
        const state = await readSession(options);
        if (state.kind === 'restored') return ok({ kind: 'authenticated', session: state.session });
        if (state.kind === 'verification-required') return ok({ kind: 'verification-required' });
        throw unexpected(response);
      }
      const code = await errorCode(response);
      if (code === 'INVALID_CREDENTIALS') return fail('invalid-credentials');
      if (code === 'RATE_LIMITED') return fail('rate-limited');
      throw unexpected(response);
    },

    async register({ displayName, handle, email, password }, options) {
      const response = await call('POST', AUTH_ROUTES.register, { email, handle: handle ?? '', displayName, password }, options);
      if (response.status === 202) return accepted(response, email);
      const code = await errorCode(response);
      const fields = code === null ? undefined : REGISTRATION_FIELDS[code];
      if (fields) return fail(rejection(fields));
      if (code === 'RATE_LIMITED') return fail('rate-limited');
      throw unexpected(response);
    },

    // Confirmation by a code is the demo's; an account confirms through the link in the e-mail.
    async verify() {
      return fail('no-pending-verification');
    },

    async requestPasswordReset(email, options) {
      return accepted(await call('POST', AUTH_ROUTES.forgotPassword, { email }, options), email);
    },

    async resetPassword() {
      return fail('no-pending-reset');
    },

    async logout() {
      const response = await call('POST', AUTH_ROUTES.logout, {});
      // 204 only: anything else (503, offline) means the session may still be valid — reject, do not pretend.
      if (response.status !== 204) throw unexpected(response);
    },

    async confirmEmail(token, options) {
      const response = await call('POST', AUTH_ROUTES.verifyEmail, { token }, options);
      if (response.status === 200) {
        await json(response, VerifyEmailResponseSchema);
        return ok(null);
      }
      const code = await errorCode(response);
      if (code === 'INVALID_VERIFICATION_TOKEN' || code === 'BAD_REQUEST') return fail('invalid-link');
      if (code === 'RATE_LIMITED') return fail('rate-limited');
      throw unexpected(response);
    },

    async resendVerification(email, options) {
      return accepted(await call('POST', AUTH_ROUTES.resendVerification, { email }, options), email);
    },

    async resetPasswordWithLink({ token, password }, options) {
      const response = await call('POST', AUTH_ROUTES.resetPassword, { token, password }, options);
      if (response.status === 200) {
        await json(response, PasswordResetResponseSchema);
        return ok(null);
      }
      const code = await errorCode(response);
      const fields = code === null ? undefined : PASSWORD_FIELDS[code];
      if (fields) return fail(rejection(fields));
      if (code === 'INVALID_RESET_TOKEN' || code === 'BAD_REQUEST') return fail('invalid-link');
      if (code === 'RATE_LIMITED') return fail('rate-limited');
      throw unexpected(response);
    },

    sessions,
  };
}
