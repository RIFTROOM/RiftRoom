import { describe, expect, it } from 'vitest';
import { isTooCommonPassword, PasswordTooCommonError } from '../domain/chosen-password.js';
import { COMMON_BASE_WORDS, COMMON_PASSWORDS } from '../domain/common-passwords.js';
import { normalizePassword } from '../domain/password.js';

const tooCommon = (raw: string, context: readonly string[] = []) => isTooCommonPassword(normalizePassword(raw), context);

describe('isTooCommonPassword (AUTH-1)', () => {
  it.each([
    ['a listed password', '1q2w3e4r5t'],
    ['a listed password in another letter case and with spaces', 'QWERTY 123456'],
    ['a Ukrainian listed password', 'Пароль12345'],
    ['the Ukrainian layout typed as Latin', 'ghjcnjgfhjkm'],
    ['a keyboard run', 'qwertyuiop'],
    ['a reversed digit run', '0987654321'],
    ['a Ukrainian keyboard run', 'йцукенгшщз'],
    ['one character repeated', 'aaaaaaaaaaaa'],
    ['a short unit repeated', 'abcabcabcabc'],
    ['a common word with digits and symbols', 'Password2026!'],
    ['a common word with a year', 'Monkey1990!!'],
    ['a common Ukrainian word with digits', 'кохання2026!'],
    ['a common word repeated', 'dragondragon'],
    ['only symbols around a short core', '!!!!ab!!!!!!'],
    ['the service name with digits', 'RiftRoom2026'],
  ])('refuses %s', (_case, password) => {
    expect(tooCommon(password)).toBe(true);
  });

  it('refuses a password built from the e-mail address, handle or display name', () => {
    const context = ['ann.koval@example.test', 'koval_music', 'Анна Коваль'];
    expect(tooCommon('ann.koval@2026', context)).toBe(true);
    expect(tooCommon('Koval_Music!', context)).toBe(true);
    expect(tooCommon('example123!', context)).toBe(true);
  });

  it.each([
    ['a passphrase', 'correct horse battery staple'],
    ['a Ukrainian passphrase', 'довгий пароль 2026'],
    ['mixed characters', 'Tr0ub4dor&3x'],
    ['random-looking digits', '8392017465'],
    ['a sentence with a common word inside', 'my password is long enough'],
  ])('accepts %s', (_case, password) => {
    expect(tooCommon(password, ['ann.koval@example.test', 'koval_music'])).toBe(false);
  });

  it('every listed password and word is already in comparison form (lower case, letters and digits only)', () => {
    for (const entry of [...COMMON_PASSWORDS, ...COMMON_BASE_WORDS]) {
      expect(entry).toBe(entry.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''));
    }
    // Whole passwords shorter than the policy would be dead entries.
    for (const entry of COMMON_PASSWORDS) expect([...entry].length).toBeGreaterThanOrEqual(10);
  });

  it('the error carries nothing of the password', () => {
    expect(new PasswordTooCommonError()).toMatchObject({ code: 'AUTH_PASSWORD_TOO_COMMON', message: 'The password is too common or too easy to guess' });
  });
});
