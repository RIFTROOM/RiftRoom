/*
 * Password policy of the `auth` module (SECURITY §2, S-3). Plain TypeScript (L1, L2).
 *
 * The list of common / breached passwords (AUTH-1) belongs to registration and password change (Stage 6.3, 6.5),
 * where a password is chosen; this file only bounds and normalises it.
 */

declare const passwordBrand: unique symbol;
/** A password in the form that is hashed and verified. Only normalizePassword() produces one. Never log it. */
export type Password = string & { readonly [passwordBrand]: true };

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/**
 * The form a password is hashed in: Unicode NFKC (NIST SP 800-63B §5.1.1.2), so the same password typed on
 * keyboards that produce different code point sequences (precomposed `й` or `и` + combining breve, a
 * full-width digit) verifies the same. Nothing is trimmed or lower-cased — spaces and letter case are part of
 * the password. Length is counted in characters (code points) after normalisation: 10–128.
 */
export function normalizePassword(raw: string): Password {
  const password = raw.normalize('NFKC');
  const length = [...password].length;
  if (length < PASSWORD_MIN_LENGTH || length > PASSWORD_MAX_LENGTH) throw new InvalidPasswordError();
  return password as Password;
}

/** The password does not meet the policy. Carries nothing of the password, not even its length. */
export class InvalidPasswordError extends Error {
  readonly code = 'AUTH_INVALID_PASSWORD';

  constructor() {
    super(`A password must be ${PASSWORD_MIN_LENGTH} to ${PASSWORD_MAX_LENGTH} characters long`);
    this.name = 'InvalidPasswordError';
  }
}
