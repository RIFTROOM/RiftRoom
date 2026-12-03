import { fail, ok, type Result } from './result';

/*
 * Rules of the Auth forms (DESIGN §4): what an email, a password, a display name and a confirmation
 * code must look like. Pure functions — the same rules for the demo adapter today and the backend later
 * (the server validates again; these only spare the user a round trip).
 */

declare const emailBrand: unique symbol;
/** A trimmed, lower-cased address that passed `parseEmail`. */
export type Email = string & { readonly [emailBrand]: true };

export const EMAIL_MAX_LENGTH = 254;
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const DISPLAY_NAME_MIN_LENGTH = 2;
export const DISPLAY_NAME_MAX_LENGTH = 40;
export const CODE_LENGTH = 6;

export type EmailError = 'email-required' | 'email-invalid';
export type PasswordError = 'password-required' | 'password-too-short' | 'password-too-long';
export type DisplayNameError = 'name-required' | 'name-too-short' | 'name-too-long';
export type ConfirmationError = 'confirm-required' | 'password-mismatch';
export type CodeError = 'code-required' | 'code-invalid';

// One "@", something before it, a dot in the domain, no spaces. Deliberately loose: the only real
// proof of an address is a confirmation code (RFC 5322 in a regex rejects valid addresses).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export function parseEmail(raw: string): Result<Email, EmailError> {
  const value = raw.trim().toLowerCase();
  if (value === '') return fail('email-required');
  if (value.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(value)) return fail('email-invalid');
  return ok(value as Email);
}

/**
 * Password for signing in: only required. Its length rules belong to creating one — an old password
 * that predates a policy must still be accepted by the form (the server decides).
 */
export function checkCurrentPassword(password: string): Result<string, 'password-required'> {
  return password === '' ? fail('password-required') : ok(password);
}

/**
 * Policy for a NEW password (NIST SP 800-63B spirit): a length range, nothing else — no forced
 * character classes. Spaces are allowed (passphrases); a password is never trimmed.
 */
export function checkNewPassword(password: string): Result<string, PasswordError> {
  if (password === '') return fail('password-required');
  // Length in code points, so emoji and non-Latin scripts count as the user sees them.
  const length = [...password].length;
  if (length < PASSWORD_MIN_LENGTH) return fail('password-too-short');
  if (length > PASSWORD_MAX_LENGTH) return fail('password-too-long');
  return ok(password);
}

export function checkConfirmation(password: string, confirmation: string): Result<string, ConfirmationError> {
  if (confirmation === '') return fail('confirm-required');
  return confirmation === password ? ok(confirmation) : fail('password-mismatch');
}

export function parseDisplayName(raw: string): Result<string, DisplayNameError> {
  const value = raw.trim().replace(/\s+/g, ' ');
  if (value === '') return fail('name-required');
  const length = [...value].length;
  if (length < DISPLAY_NAME_MIN_LENGTH) return fail('name-too-short');
  if (length > DISPLAY_NAME_MAX_LENGTH) return fail('name-too-long');
  return ok(value);
}

/** A six-digit confirmation code; spaces and dashes people type or paste ("123 456") are ignored. */
export function parseCode(raw: string): Result<string, CodeError> {
  const value = raw.replace(/[\s-]/g, '');
  if (value === '') return fail('code-required');
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(value) ? ok(value) : fail('code-invalid');
}
