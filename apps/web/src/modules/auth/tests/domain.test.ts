import { describe, expect, it } from 'vitest';
import { checkConfirmation, checkCurrentPassword, checkNewPassword, parseCode, parseDisplayName, parseEmail, parseHandle, type Email } from '../domain/credentials';
import { validateLogin, validateNewPassword, validatePasswordReset, validateRegistration, validateResetRequest, validateVerification } from '../domain/forms';
import { readLinkToken } from '../domain/link-token';
import { DEFAULT_RETURN_TO, sanitizeReturnTo, withReturnTo } from '../domain/return-to';
import { createAccountSession, createAccountUser, createAuthUser, createSession, initialsOf, isExpired, userId } from '../domain/session';

const EMAIL = 'olena@example.com' as Email;

describe('email', () => {
  it('trims and lower-cases a valid address', () => {
    expect(parseEmail('  Olena.K@Example.COM ')).toEqual({ ok: true, value: 'olena.k@example.com' });
  });

  it.each([
    ['', 'email-required'],
    ['   ', 'email-required'],
    ['olena', 'email-invalid'],
    ['olena@', 'email-invalid'],
    ['@example.com', 'email-invalid'],
    ['olena@example', 'email-invalid'],
    ['olena@exa mple.com', 'email-invalid'],
    ['o@l@example.com', 'email-invalid'],
    ['olena@example..com', 'email-invalid'],
    [`${'a'.repeat(250)}@example.com`, 'email-invalid'],
  ])('%j → %s', (raw, error) => {
    expect(parseEmail(raw)).toEqual({ ok: false, error });
  });
});

describe('password', () => {
  it('signing in only requires one (an old password may predate the policy)', () => {
    expect(checkCurrentPassword('')).toEqual({ ok: false, error: 'password-required' });
    expect(checkCurrentPassword('x')).toEqual({ ok: true, value: 'x' });
  });

  it('a new one: 8–128 characters as the user sees them, nothing else forced; never trimmed', () => {
    expect(checkNewPassword('')).toEqual({ ok: false, error: 'password-required' });
    expect(checkNewPassword('1234567')).toEqual({ ok: false, error: 'password-too-short' });
    expect(checkNewPassword('12345678')).toEqual({ ok: true, value: '12345678' });
    expect(checkNewPassword('усі малі літери')).toEqual({ ok: true, value: 'усі малі літери' });
    expect(checkNewPassword('  space  ')).toEqual({ ok: true, value: '  space  ' });
    // Seven emoji are seven characters, not fourteen UTF-16 units.
    expect(checkNewPassword('🎧🎧🎧🎧🎧🎧🎧')).toEqual({ ok: false, error: 'password-too-short' });
    expect(checkNewPassword('a'.repeat(128)).ok).toBe(true);
    expect(checkNewPassword('a'.repeat(129))).toEqual({ ok: false, error: 'password-too-long' });
  });

  it('confirmation must be given and match exactly', () => {
    expect(checkConfirmation('password1', '')).toEqual({ ok: false, error: 'confirm-required' });
    expect(checkConfirmation('password1', 'password2')).toEqual({ ok: false, error: 'password-mismatch' });
    expect(checkConfirmation('password1', 'password1 ')).toEqual({ ok: false, error: 'password-mismatch' });
    expect(checkConfirmation('password1', 'password1').ok).toBe(true);
  });
});

describe('display name and code', () => {
  it('names are trimmed, inner spaces collapsed, 2–40 characters', () => {
    expect(parseDisplayName('  Олена   Коваль ')).toEqual({ ok: true, value: 'Олена Коваль' });
    expect(parseDisplayName(' ')).toEqual({ ok: false, error: 'name-required' });
    expect(parseDisplayName('О')).toEqual({ ok: false, error: 'name-too-short' });
    expect(parseDisplayName('О'.repeat(41))).toEqual({ ok: false, error: 'name-too-long' });
  });

  it('codes are six digits; spaces and dashes people type or paste are ignored', () => {
    expect(parseCode('123 456')).toEqual({ ok: true, value: '123456' });
    expect(parseCode('123-456')).toEqual({ ok: true, value: '123456' });
    expect(parseCode('')).toEqual({ ok: false, error: 'code-required' });
    expect(parseCode('12345')).toEqual({ ok: false, error: 'code-invalid' });
    expect(parseCode('12345a')).toEqual({ ok: false, error: 'code-invalid' });
    expect(parseCode('1234567')).toEqual({ ok: false, error: 'code-invalid' });
  });
});

describe('forms', () => {
  it('login: every invalid field at once', () => {
    expect(validateLogin({ email: '', password: '' })).toEqual({ ok: false, error: { email: 'email-required', password: 'password-required' } });
    expect(validateLogin({ email: 'OLENA@example.com', password: 'p' })).toEqual({ ok: true, value: { email: 'olena@example.com', password: 'p' } });
  });

  it('registration: name, email, policy and matching confirmation', () => {
    expect(validateRegistration({ displayName: '', email: 'x', password: 'short', confirmPassword: 'other' })).toEqual({
      ok: false,
      error: { displayName: 'name-required', email: 'email-invalid', password: 'password-too-short', confirmPassword: 'password-mismatch' },
    });
    expect(validateRegistration({ displayName: 'Олена', email: EMAIL, password: 'long enough', confirmPassword: 'long enough' })).toEqual({
      ok: true,
      value: { displayName: 'Олена', handle: null, email: EMAIL, password: 'long enough' },
    });
  });

  it('verification, reset request and reset', () => {
    expect(validateVerification(EMAIL, { code: '12' })).toEqual({ ok: false, error: { code: 'code-invalid' } });
    expect(validateVerification(EMAIL, { code: '000111' })).toEqual({ ok: true, value: { email: EMAIL, code: '000111' } });
    expect(validateResetRequest({ email: 'nope' })).toEqual({ ok: false, error: { email: 'email-invalid' } });
    expect(validatePasswordReset(EMAIL, { code: '', password: 'new password', confirmPassword: 'other' })).toEqual({
      ok: false,
      error: { code: 'code-required', confirmPassword: 'password-mismatch' },
    });
    expect(validatePasswordReset(EMAIL, { code: '123456', password: 'new password', confirmPassword: 'new password' })).toEqual({
      ok: true,
      value: { email: EMAIL, code: '123456', password: 'new password' },
    });
  });
});

describe('user and session', () => {
  it('initials: up to two words, as letters (not UTF-16 halves)', () => {
    expect(initialsOf('Олена Коваль')).toBe('ОК');
    expect(initialsOf('олена')).toBe('О');
    expect(initialsOf('Анна Марія Шевчук')).toBe('АМ');
    expect(initialsOf('𝒜lex Smith')).toBe('𝒜S');
  });

  it('a user is built from valid parts only', () => {
    expect(createAuthUser({ id: 'u1', displayName: ' Олена ', email: 'Olena@Example.com', emailVerified: true })).toEqual({
      ok: true,
      value: { id: 'u1', handle: 'olena', displayName: 'Олена', email: 'olena@example.com', initials: 'О', emailVerified: true },
    });
    expect(createAuthUser({ id: 'bad id', displayName: 'Олена', email: EMAIL, emailVerified: true })).toEqual({ ok: false, error: 'invalid-user' });
    expect(createAuthUser({ id: 'u1', displayName: '', email: EMAIL, emailVerified: true }).ok).toBe(false);
    expect(createAuthUser({ id: 'u1', displayName: 'Олена', email: 'nope', emailVerified: true }).ok).toBe(false);
    expect(userId('x'.repeat(65)).ok).toBe(false);
  });

  it('a session expires at its end, and an unreadable end counts as expired', () => {
    const user = createAuthUser({ id: 'u1', displayName: 'Олена', email: EMAIL, emailVerified: true });
    if (!user.ok) throw new Error('fixture');
    const start = new Date('2026-12-03T10:00:00.000Z');
    const session = createSession(user.value, 'demo', start, 60_000);
    expect(session).toEqual({ user: user.value, kind: 'demo', startedAt: '2026-12-03T10:00:00.000Z', expiresAt: '2026-12-03T10:01:00.000Z' });
    expect(isExpired(session, new Date('2026-12-03T10:00:59.999Z'))).toBe(false);
    expect(isExpired(session, new Date('2026-12-03T10:01:00.000Z'))).toBe(true);
    expect(isExpired({ expiresAt: 'garbage' }, start)).toBe(true);
  });
});

describe('returnTo (no open redirect)', () => {
  it.each([
    ['/music', '/music'],
    ['/chat/c1?x=1#m', '/chat/c1?x=1#m'],
    ['/account', '/account'],
    ['/%2F%2Fevil.example', '/%2F%2Fevil.example'],
  ])('keeps a path of this app: %s', (raw, expected) => {
    expect(sanitizeReturnTo(raw)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    '',
    'music',
    'https://evil.example/',
    '//evil.example',
    '///evil.example',
    '/\\evil.example',
    '/\\/evil.example',
    '\\\\evil.example',
    'javascript:alert(1)',
    '/music\nSet-Cookie: x',
    '/\t/evil.example',
    '/login',
    '/login/',
    '/register?returnTo=/music',
    '/verify',
    '/forgot-password',
    '/reset-password',
    `/${'a'.repeat(600)}`,
  ])('refuses %j → "/"', (raw) => {
    expect(sanitizeReturnTo(raw)).toBe(DEFAULT_RETURN_TO);
  });

  it('builds links that carry it only when it is somewhere other than Home', () => {
    expect(withReturnTo('/login', '/music')).toBe('/login?returnTo=%2Fmusic');
    expect(withReturnTo('/login', '/')).toBe('/login');
    expect(withReturnTo('/login', 'https://evil.example')).toBe('/login');
  });
});

describe('account (Stage 6.7)', () => {
  it('handle: the server\'s shape — a leading @ and letter case forgiven, nothing else', () => {
    expect(parseHandle(' @Olena_K ')).toEqual({ ok: true, value: 'olena_k' });
    for (const raw of ['ol', 'a'.repeat(31), '1olena', 'olena__k', 'olena_', 'оlena', 'ole-na', 'ole na']) expect(parseHandle(raw)).toEqual({ ok: false, error: 'handle-invalid' });
    expect(parseHandle('  ')).toEqual({ ok: false, error: 'handle-required' });
  });

  it('registration asks for a handle only for an account', () => {
    const raw = { displayName: 'Олена', email: EMAIL, password: 'long enough', confirmPassword: 'long enough' };
    expect(validateRegistration(raw, { requireHandle: true })).toEqual({ ok: false, error: { handle: 'handle-required' } });
    expect(validateRegistration({ ...raw, handle: '@Olena' }, { requireHandle: true })).toEqual({ ok: true, value: { displayName: 'Олена', handle: 'olena', email: EMAIL, password: 'long enough' } });
    expect(validateNewPassword({ password: 'long enough', confirmPassword: 'other' })).toEqual({ ok: false, error: { confirmPassword: 'password-mismatch' } });
    expect(validateNewPassword({ password: 'long enough', confirmPassword: 'long enough' })).toEqual({ ok: true, value: 'long enough' });
  });

  it('the token of a link: from the fragment only, of a plausible shape', () => {
    const token = 'abcDEF0123456789_-xyz';
    expect(readLinkToken(`#token=${token}`)).toBe(token);
    expect(readLinkToken(`token=${token}`)).toBe(token);
    expect(readLinkToken('')).toBeNull();
    expect(readLinkToken('#token=short')).toBeNull();
    expect(readLinkToken(`#token=${'a'.repeat(129)}`)).toBeNull();
    expect(readLinkToken('#token=<script>alert(1)</script>xxxxxxxx')).toBeNull();
    expect(readLinkToken(`#other=${token}`)).toBeNull();
  });

  it('an account user is the server\'s projection: no e-mail, no client-side expiry', () => {
    const user = createAccountUser({ id: '6f1c2a54-9d0e-4b8a-a7c1-2f3e4d5c6b7a', handle: 'olena', displayName: ' Олена Коваль ' });
    expect(user).toEqual({ ok: true, value: { id: '6f1c2a54-9d0e-4b8a-a7c1-2f3e4d5c6b7a', handle: 'olena', displayName: 'Олена Коваль', email: null, initials: 'ОК', emailVerified: true } });
    expect(createAccountUser({ id: 'u1', handle: 'Bad Handle', displayName: 'x' }).ok).toBe(false);
    expect(createAccountUser({ id: 'u1', handle: 'olena', displayName: '   ' }).ok).toBe(false);
    if (!user.ok) throw new Error('fixture');
    const session = createAccountSession(user.value);
    expect(session).toMatchObject({ kind: 'account', startedAt: null, expiresAt: null });
    expect(isExpired(session, new Date('2999-01-01'))).toBe(false);
  });
});
