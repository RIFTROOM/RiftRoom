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
  RevokeOtherSessionsRequestSchema,
  RevokeOtherSessionsResponseSchema,
  RevokeSessionRequestSchema,
  SESSION_LIST_LIMIT,
  SessionListResponseSchema,
  SessionStateResponseSchema,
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
      session: '/api/auth/session',
      sessions: '/api/auth/sessions',
      revokeSession: '/api/auth/sessions/revoke',
      revokeOtherSessions: '/api/auth/sessions/revoke-others',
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

describe('session management contracts (Stage 6.6)', () => {
  const session = {
    id: '0193b2a4-7c1e-7d2a-9f00-3a5b6c7d8e9f',
    current: true,
    createdAt: '2026-12-06T10:00:00.000Z',
    lastSeenAt: '2026-12-06T11:00:00.000Z',
    device: { kind: 'desktop', os: 'macOS', browser: 'Safari' },
  };

  it('a list item holds an id, the current flag, two times and a device made of fixed values — nothing else', () => {
    expect(SessionListResponseSchema.parse({ sessions: [session], truncated: false })).toEqual({ sessions: [session], truncated: false });
    for (const extra of [{ ip: '203.0.113.7' }, { userAgent: 'Mozilla/5.0' }, { tokenHash: 'a'.repeat(64) }, { location: 'Kyiv' }]) {
      expect(SessionListResponseSchema.safeParse({ sessions: [{ ...session, ...extra }], truncated: false }).success).toBe(false);
    }
    expect(SessionListResponseSchema.safeParse({ sessions: [{ ...session, device: { ...session.device, browser: '<b>x</b>' } }], truncated: false }).success).toBe(false);
    expect(SessionListResponseSchema.safeParse({ sessions: [{ ...session, device: { ...session.device, model: 'Pixel' } }], truncated: false }).success).toBe(false);
  });

  it('the list is bounded', () => {
    const many = Array.from({ length: SESSION_LIST_LIMIT + 1 }, () => ({ ...session, current: false }));
    expect(SessionListResponseSchema.safeParse({ sessions: many, truncated: true }).success).toBe(false);
    expect(SessionListResponseSchema.safeParse({ sessions: many.slice(1), truncated: true }).success).toBe(true);
  });

  it('revoke takes one session id; revoke-others takes an empty body and answers a count', () => {
    expect(RevokeSessionRequestSchema.parse({ sessionId: session.id })).toEqual({ sessionId: session.id });
    expect(RevokeSessionRequestSchema.safeParse({ sessionId: 'not-a-uuid' }).success).toBe(false);
    expect(RevokeSessionRequestSchema.safeParse({ sessionId: session.id, userId: session.id }).success).toBe(false);
    expect(RevokeOtherSessionsRequestSchema.safeParse({}).success).toBe(true);
    expect(RevokeOtherSessionsRequestSchema.safeParse({ keep: session.id }).success).toBe(false);
    expect(RevokeOtherSessionsResponseSchema.safeParse({ revoked: 2 }).success).toBe(true);
    expect(RevokeOtherSessionsResponseSchema.safeParse({ revoked: -1 }).success).toBe(false);
  });
});

describe('session state contract (Stage 6.7)', () => {
  const user = { id: '0194f5d2-7f3a-7c1e-9b2a-1d4e5f6a7b8c', handle: 'anna_k', displayName: 'Анна К.' };

  it('three states decided by the server; only an authenticated one carries the public profile', () => {
    expect(SessionStateResponseSchema.parse({ status: 'anonymous' })).toEqual({ status: 'anonymous' });
    expect(SessionStateResponseSchema.parse({ status: 'verification_required' })).toEqual({ status: 'verification_required' });
    expect(SessionStateResponseSchema.parse({ status: 'authenticated', user })).toEqual({ status: 'authenticated', user });
    expect(SessionStateResponseSchema.safeParse({ status: 'authenticated' }).success).toBe(false);
    expect(SessionStateResponseSchema.safeParse({ status: 'signed_in', user }).success).toBe(false);
  });

  it('nothing beyond the narrow projection fits: no e-mail, session id, token, expiry or account data', () => {
    for (const extra of [{ email: 'anna@example.test' }, { emailVerified: true }, { role: 'user' }]) {
      expect(SessionStateResponseSchema.safeParse({ status: 'authenticated', user: { ...user, ...extra } }).success).toBe(false);
    }
    for (const extra of [{ sessionId: user.id }, { expiresAt: '2026-12-06T10:00:00.000Z' }, { token: 'x' }]) {
      expect(SessionStateResponseSchema.safeParse({ status: 'authenticated', user, ...extra }).success).toBe(false);
      expect(SessionStateResponseSchema.safeParse({ status: 'verification_required', ...extra }).success).toBe(false);
    }
    expect(SessionStateResponseSchema.safeParse({ status: 'authenticated', user: { ...user, id: 'not-a-uuid' } }).success).toBe(false);
  });
});
