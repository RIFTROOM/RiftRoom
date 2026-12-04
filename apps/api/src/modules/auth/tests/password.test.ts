import { describe, expect, it } from 'vitest';
import { InvalidPasswordError, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, normalizePassword } from '../domain/password.js';

describe('normalizePassword (SECURITY §2, S-3)', () => {
  it(`accepts ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters, counted as characters, not bytes`, () => {
    expect(normalizePassword('a'.repeat(PASSWORD_MIN_LENGTH))).toHaveLength(PASSWORD_MIN_LENGTH);
    expect([...normalizePassword('ї'.repeat(PASSWORD_MAX_LENGTH))]).toHaveLength(PASSWORD_MAX_LENGTH);
    expect([...normalizePassword('🔑'.repeat(PASSWORD_MIN_LENGTH))]).toHaveLength(PASSWORD_MIN_LENGTH);
    expect(() => normalizePassword('a'.repeat(PASSWORD_MIN_LENGTH - 1))).toThrow(InvalidPasswordError);
    expect(() => normalizePassword('a'.repeat(PASSWORD_MAX_LENGTH + 1))).toThrow(InvalidPasswordError);
  });

  it('keeps spaces and letter case: they are part of the password', () => {
    expect(normalizePassword('  Пароль Дуже Довгий  ')).toBe('  Пароль Дуже Довгий  ');
  });

  it('normalises to NFKC: the same password typed as different code points is one password', () => {
    expect(normalizePassword('ключ-йога-2026')).toBe(normalizePassword('ключ-и\u0306ога-2026'));
    expect(normalizePassword('пароль\uFF11\uFF12\uFF13\uFF14')).toBe('пароль1234');
  });

  it('never puts the password, or its length, into the error', () => {
    const secret = 'short-7f3a';
    let error: unknown;
    try {
      normalizePassword(secret.slice(0, 5));
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(InvalidPasswordError);
    const text = JSON.stringify({ ...(error as object), message: (error as Error).message });
    expect(text).not.toContain('short');
    expect(text).not.toMatch(/\b5\b/);
  });
});
