import { describe, expect, it } from 'vitest';
import {
  AcceptedResponseSchema,
  AUTH_ROUTES,
  LoginRequestSchema,
  LoginResponseSchema,
  LogoutRequestSchema,
  RegisterRequestSchema,
  ResendVerificationRequestSchema,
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
