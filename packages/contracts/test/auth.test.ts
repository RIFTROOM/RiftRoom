import { describe, expect, it } from 'vitest';
import {
  AcceptedResponseSchema,
  AUTH_ROUTES,
  ForgotPasswordRequestSchema,
  LoginRequestSchema,
  LoginResponseSchema,
  LogoutRequestSchema,
  PasswordResetResponseSchema,
  RegisterRequestSchema,
  ResendVerificationRequestSchema,
  RESET_PASSWORD_PAGE,
  RESET_PASSWORD_TOKEN_PARAMETER,
  ResetPasswordRequestSchema,
  VERIFY_EMAIL_PAGE,
  VerifyEmailRequestSchema,
  VerifyEmailResponseSchema,
} from '../src/index.js';

const registration = { email: 'anna@example.test', handle: 'anna_k', displayName: 'Анна К.', password: 'довгий пароль 2026' };

describe('registration contract (Stage 6.3)', () => {
  it('accepts a complete request and rejects unknown fields', () => {
    expect(RegisterRequestSchema.parse(registration)).toEqual(registration);
    expect(RegisterRequestSchema.safeParse({ ...registration, role: 'admin' }).success).toBe(false);
    expect(RegisterRequestSchema.safeParse({ ...registration, email: undefined }).success).toBe(false);
    expect(RegisterRequestSchema.safeParse({ ...registration, displayName: undefined }).success).toBe(true);
  });

  it('bounds the size of every field (the domain rules decide the rest)', () => {
    expect(RegisterRequestSchema.safeParse({ ...registration, password: 'x'.repeat(1025) }).success).toBe(false);
    expect(RegisterRequestSchema.safeParse({ ...registration, email: `${'a'.repeat(320)}@x.test` }).success).toBe(false);
    expect(RegisterRequestSchema.safeParse({ ...registration, handle: '' }).success).toBe(false);
  });

  it('resend and verify take only their one field', () => {
    expect(ResendVerificationRequestSchema.parse({ email: 'a@b.test' })).toEqual({ email: 'a@b.test' });
    expect(ResendVerificationRequestSchema.safeParse({ email: 'a@b.test', handle: 'x' }).success).toBe(false);
    expect(VerifyEmailRequestSchema.safeParse({ token: 'x'.repeat(129) }).success).toBe(false);
  });

  it('the accepted answer is one fixed body; nothing else fits in it', () => {
    expect(AcceptedResponseSchema.parse({ status: 'accepted' })).toEqual({ status: 'accepted' });
    expect(AcceptedResponseSchema.safeParse({ status: 'accepted', userId: 'x' }).success).toBe(false);
    expect(VerifyEmailResponseSchema.safeParse({ status: 'verified', email: 'a@b.test' }).success).toBe(false);
  });

  it('routes and the verification page', () => {
    expect(AUTH_ROUTES).toEqual({
      login: '/api/auth/login',
      logout: '/api/auth/logout',
      register: '/api/auth/register',
      resendVerification: '/api/auth/email/resend',
      verifyEmail: '/api/auth/email/verify',
      forgotPassword: '/api/auth/password/forgot',
      resetPassword: '/api/auth/password/reset',
    });
    expect(VERIFY_EMAIL_PAGE).toBe('/verify-email');
  });
});


describe('login and logout contracts', () => {
  it('bounds input, without using the password rules for a newly chosen password', () => {
    expect(LoginRequestSchema.safeParse({ email: 'a@example.test', password: 'old' }).success).toBe(true);
    expect(LoginRequestSchema.safeParse({ email: 'a@example.test', password: 'x'.repeat(1025) }).success).toBe(false);
  });

  it('does not hand a token to JavaScript and only accepts an empty logout body', () => {
    expect(LoginResponseSchema.safeParse({ status: 'verification_required' }).success).toBe(true);
    expect(LoginResponseSchema.safeParse({ status: 'authenticated', token: 'synthetic' }).success).toBe(false);
    expect(LogoutRequestSchema.safeParse({}).success).toBe(true);
    expect(LogoutRequestSchema.safeParse({ userId: 'other' }).success).toBe(false);
  });
});

describe('password reset contracts (Stage 6.5)', () => {
  it('the request takes only an e-mail address, bounded like registration', () => {
    expect(ForgotPasswordRequestSchema.parse({ email: 'reset@example.test' })).toEqual({ email: 'reset@example.test' });
    expect(ForgotPasswordRequestSchema.safeParse({ email: 'reset@example.test', redirect: 'https://evil.test' }).success).toBe(false);
    expect(ForgotPasswordRequestSchema.safeParse({ email: `${'a'.repeat(320)}@x.test` }).success).toBe(false);
  });

  it('the reset takes a bounded token and a bounded new password, nothing else', () => {
    const body = { token: 'x'.repeat(43), password: 'новий довгий пароль 2026' };
    expect(ResetPasswordRequestSchema.parse(body)).toEqual(body);
    expect(ResetPasswordRequestSchema.safeParse({ ...body, token: 'x'.repeat(129) }).success).toBe(false);
    expect(ResetPasswordRequestSchema.safeParse({ ...body, password: 'x'.repeat(1025) }).success).toBe(false);
    expect(ResetPasswordRequestSchema.safeParse({ ...body, userId: 'other' }).success).toBe(false);
  });

  it('the answer carries no session, cookie value or account data; the link keeps the token in the fragment', () => {
    expect(PasswordResetResponseSchema.parse({ status: 'password_reset' })).toEqual({ status: 'password_reset' });
    expect(PasswordResetResponseSchema.safeParse({ status: 'password_reset', session: 'synthetic' }).success).toBe(false);
    expect(RESET_PASSWORD_PAGE).toBe('/reset-password');
    expect(RESET_PASSWORD_TOKEN_PARAMETER).toBe('token');
  });
});
