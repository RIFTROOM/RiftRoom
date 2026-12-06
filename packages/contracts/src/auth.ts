import { z } from 'zod';

/*
 * Registration and e-mail verification (Stage 6.3, AUTH-1 / AUTH-2). The schemas bound the shape and size of
 * the input; the server's domain rules decide the rest (an e-mail address, a handle, a display name and a
 * password policy) and answer with the specific ErrorCode. Unknown fields are rejected (strict).
 *
 * Neutrality: registration and resending the verification answer the same 202 `accepted` whether or not the
 * e-mail address already has an account — the address owner learns the outcome from the mail, nobody else.
 */

/** Routes under the API prefix. All are POST with `Content-Type: application/json`. */
export const AUTH_ROUTES = Object.freeze({
  login: '/api/auth/login',
  logout: '/api/auth/logout',
  register: '/api/auth/register',
  resendVerification: '/api/auth/email/resend',
  verifyEmail: '/api/auth/email/verify',
  forgotPassword: '/api/auth/password/forgot',
  resetPassword: '/api/auth/password/reset',
  /** GET: who the session cookie of this request belongs to (Stage 6.7) — read-only. */
  session: '/api/auth/session',
  /** GET: the caller's active sessions. */
  sessions: '/api/auth/sessions',
  revokeSession: '/api/auth/sessions/revoke',
  revokeOtherSessions: '/api/auth/sessions/revoke-others',
});

/**
 * The web page the verification mail links to: `<public web origin>/verify-email#token=<token>`. The token is in
 * the fragment, so it never reaches a server log or a Referer header; opening the link changes nothing — the page
 * sends the token to `AUTH_ROUTES.verifyEmail` (POST).
 */
export const VERIFY_EMAIL_PAGE = '/verify-email';
export const VERIFY_EMAIL_TOKEN_PARAMETER = 'token';

export const RegisterRequestSchema = z
  .object({
    email: z.string().min(1).max(320),
    handle: z.string().min(1).max(64),
    /** Optional (AUTH-1 asks for e-mail, handle and password): without it the handle is the display name. */
    displayName: z.string().min(1).max(200).optional(),
    password: z.string().min(1).max(1024),
  })
  .strict();
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const ResendVerificationRequestSchema = z.object({ email: z.string().min(1).max(320) }).strict();
export type ResendVerificationRequest = z.infer<typeof ResendVerificationRequestSchema>;

/** 202 of register and resend — the same body for every accepted request. */
export const AcceptedResponseSchema = z.object({ status: z.literal('accepted') }).strict();
export type AcceptedResponse = z.infer<typeof AcceptedResponseSchema>;

export const VerifyEmailRequestSchema = z.object({ token: z.string().min(1).max(128) }).strict();
export type VerifyEmailRequest = z.infer<typeof VerifyEmailRequestSchema>;

/** 200 of verify — also for a repeated request with a token that was already used (idempotent). */
export const VerifyEmailResponseSchema = z.object({ status: z.literal('verified') }).strict();
export type VerifyEmailResponse = z.infer<typeof VerifyEmailResponseSchema>;

/** Sign-in uses the stored password, not the policy for choosing a new one. */
export const LoginRequestSchema = z.object({
  email: z.string().max(320),
  password: z.string().max(1024),
}).strict();
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const LoginResponseSchema = z.object({
  status: z.enum(['authenticated', 'verification_required']),
}).strict();
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

export const LogoutRequestSchema = z.strictObject({});

/*
 * Password reset (Stage 6.5, AUTH-5). Asking for a reset answers the same 202 `accepted` whether or not the
 * address has an account (the mail is the only outcome); the reset itself sets the new password, ends every
 * session of the account and signs nobody in — the user signs in with the new password afterwards.
 */

/**
 * The web page the reset mail links to: `<public web origin>/reset-password#token=<token>`. As with verification,
 * the token is in the fragment (never in a server log or a Referer header) and opening the link changes nothing —
 * the page sends the token and the new password to `AUTH_ROUTES.resetPassword` (POST).
 */
export const RESET_PASSWORD_PAGE = '/reset-password';
export const RESET_PASSWORD_TOKEN_PARAMETER = 'token';

export const ForgotPasswordRequestSchema = z.object({ email: z.string().min(1).max(320) }).strict();
export type ForgotPasswordRequest = z.infer<typeof ForgotPasswordRequestSchema>;

/** The new password is checked against the same policy as at registration. */
export const ResetPasswordRequestSchema = z
  .object({
    token: z.string().min(1).max(128),
    password: z.string().min(1).max(1024),
  })
  .strict();
export type ResetPasswordRequest = z.infer<typeof ResetPasswordRequestSchema>;

/** 200 of a reset: no session, no cookie, no account data. */
export const PasswordResetResponseSchema = z.object({ status: z.literal('password_reset') }).strict();
export type PasswordResetResponse = z.infer<typeof PasswordResetResponseSchema>;

/*
 * Session management (Stage 6.6, AUTH-6), for a signed-in, verified account only. The list holds the caller's own
 * active sessions and nothing that identifies a network or a place: no IP address, no location, no raw User-Agent,
 * no token or hash — the device is described by a few fixed values only.
 */

/** Most sessions one list answer holds; `truncated` tells that the account has more. */
export const SESSION_LIST_LIMIT = 50;

/** A session id (UUID, any version, any letter case). */
const SessionIdSchema = z.string().regex(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/);

export const DeviceSummarySchema = z
  .object({
    kind: z.enum(['desktop', 'mobile', 'tablet', 'unknown']),
    os: z.enum(['Windows', 'macOS', 'iOS', 'Android', 'ChromeOS', 'Linux', 'other', 'unknown']),
    browser: z.enum(['Edge', 'Opera', 'Firefox', 'Chrome', 'Safari', 'other', 'unknown']),
  })
  .strict();
export type DeviceSummary = z.infer<typeof DeviceSummarySchema>;

export const SessionSummarySchema = z
  .object({
    id: SessionIdSchema,
    /** The session of this very request (its cookie). */
    current: z.boolean(),
    createdAt: z.iso.datetime(),
    /** Updated at most every 10 minutes (SECURITY §2). */
    lastSeenAt: z.iso.datetime(),
    device: DeviceSummarySchema,
  })
  .strict();
export type SessionSummary = z.infer<typeof SessionSummarySchema>;

/** 200 of GET sessions: the current session first, then the most recently seen. */
export const SessionListResponseSchema = z
  .object({
    sessions: z.array(SessionSummarySchema).max(SESSION_LIST_LIMIT),
    truncated: z.boolean(),
  })
  .strict();
export type SessionListResponse = z.infer<typeof SessionListResponseSchema>;

/**
 * Ends one other session of the caller — 204 whether or not the id names an active session of theirs (another user's,
 * an unknown and an already ended session alike change nothing). The id of the caller's current session is refused
 * with 400 BAD_REQUEST: nothing changes and the cookie stays. The current session ends only through
 * POST /api/auth/logout (AUTH_ROUTES.logout), which can be retried after a 503.
 */
export const RevokeSessionRequestSchema = z.object({ sessionId: SessionIdSchema }).strict();
export type RevokeSessionRequest = z.infer<typeof RevokeSessionRequestSchema>;

/** Ends every other session of the caller; the current one always stays. */
export const RevokeOtherSessionsRequestSchema = z.strictObject({});
export const RevokeOtherSessionsResponseSchema = z.object({ revoked: z.number().int().nonnegative() }).strict();
export type RevokeOtherSessionsResponse = z.infer<typeof RevokeOtherSessionsResponseSchema>;

/*
 * The state of the session cookie (Stage 6.7, web restore and route guards). `GET /api/auth/session` reads, never
 * changes: no session is touched or prolonged, no cookie is set or cleared. Three states, decided by the server only:
 * - `anonymous` — no cookie, or one that names no valid session of an active account (unknown, revoked, expired);
 * - `verification_required` — a valid session of an active account whose e-mail address is not verified yet: it
 *   may only sign out or ask for the verification mail again; nothing about the account is returned;
 * - `authenticated` — a valid session of an active, verified account, with its public profile only (id, handle,
 *   display name): no e-mail address, role, status, privacy, session id, token or expiry.
 * A store failure answers 503 (never `anonymous`).
 */
export const SessionUserSchema = z
  .object({
    id: z.uuid(),
    handle: z.string().min(1).max(64),
    displayName: z.string().min(1).max(200),
  })
  .strict();
export type SessionUser = z.infer<typeof SessionUserSchema>;

export const SessionStateResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('anonymous') }).strict(),
  z.object({ status: z.literal('verification_required') }).strict(),
  z.object({ status: z.literal('authenticated'), user: SessionUserSchema }).strict(),
]);
export type SessionStateResponse = z.infer<typeof SessionStateResponseSchema>;
