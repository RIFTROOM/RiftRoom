import { describe, expect, it } from 'vitest';
import { EMAIL_MAX_LENGTH, EmailAlreadyRegisteredError, InvalidEmailError, normalizeEmail } from '../domain/user.js';

describe('normalizeEmail', () => {
  it('trims and lower-cases, so one address is one account', () => {
    expect(normalizeEmail('  Ann.Lee@Example.COM\t')).toBe('ann.lee@example.com');
    expect(normalizeEmail('ann.lee@example.com')).toBe(normalizeEmail('ANN.LEE@EXAMPLE.COM'));
  });

  it.each([
    ['empty', ''],
    ['only whitespace', '   '],
    ['no @', 'ann.example.com'],
    ['nothing before @', '@example.com'],
    ['nothing after @', 'ann@'],
    ['two @', 'ann@lee@example.com'],
    ['inner whitespace', 'ann lee@example.com'],
    ['a list separator (two recipients)', 'ann@example.com,eve@example.com'],
    ['a semicolon', 'ann;eve@example.com'],
    ['angle brackets', '<ann@example.com>'],
    ['a quote', '"ann"@example.com'],
    ['a line break', 'ann@example.com\r\nBcc: eve@example.com'],
    ['a control character', 'ann\u0000@example.com'],
  ])('rejects an address with %s', (_case, raw) => {
    expect(() => normalizeEmail(raw)).toThrow(InvalidEmailError);
  });

  it(`accepts up to ${EMAIL_MAX_LENGTH} characters and no more`, () => {
    const domain = '@example.com';
    expect(normalizeEmail(`${'a'.repeat(EMAIL_MAX_LENGTH - domain.length)}${domain}`)).toHaveLength(EMAIL_MAX_LENGTH);
    expect(() => normalizeEmail(`${'a'.repeat(EMAIL_MAX_LENGTH - domain.length + 1)}${domain}`)).toThrow(InvalidEmailError);
  });

  it('never puts the input into the error — an address is personal data', () => {
    const raw = 'secret-marker-7f3a no-at-sign';
    let error: unknown;
    try {
      normalizeEmail(raw);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(InvalidEmailError);
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain('secret-marker-7f3a');
  });
});

describe('domain errors', () => {
  it('carry a stable code and no personal data', () => {
    expect(new InvalidEmailError()).toMatchObject({ code: 'USERS_INVALID_EMAIL', message: 'Invalid e-mail address' });
    expect(new EmailAlreadyRegisteredError()).toMatchObject({
      code: 'USERS_EMAIL_ALREADY_REGISTERED',
      message: 'The e-mail address is already registered',
    });
  });
});
