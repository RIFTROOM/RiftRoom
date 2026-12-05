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
