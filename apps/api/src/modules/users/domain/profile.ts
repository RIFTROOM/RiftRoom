/*
 * The public profile of an account (Stage 6.1): handle and display name. Plain TypeScript — no Nest, Prisma or
 * Redis (L1, L2).
 *
 * Handle policy for the MVP (PRODUCT P-6, decided in docs/implementation/USERS_AUTH_FOUNDATION.md §2):
 * Latin ASCII only, one canonical form, so that uniqueness is case-insensitive and unambiguous.
 */

declare const handleBrand: unique symbol;
/** A handle in its canonical form. Only normalizeHandle() produces one. */
export type Handle = string & { readonly [handleBrand]: true };

declare const displayNameBrand: unique symbol;
/** A display name in its canonical form. Only normalizeDisplayName() produces one. */
export type DisplayName = string & { readonly [displayNameBrand]: true };

export interface Profile {
  readonly handle: Handle;
  readonly displayName: DisplayName;
}

export const HANDLE_MIN_LENGTH = 3;
export const HANDLE_MAX_LENGTH = 30;
export const DISPLAY_NAME_MIN_LENGTH = 2;
export const DISPLAY_NAME_MAX_LENGTH = 40;

/**
 * Lower-case Latin letters and digits, single underscores between them, starting with a letter. The same rule is
 * a CHECK constraint on users.profiles (migration 20261204100000_users_account_profile).
 */
const CANONICAL_HANDLE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

/**
 * Handles that would read as the service itself or collide with routes (`/profile/:handle`), compared in
 * canonical form. Kept short on purpose: it guards against impersonation, it is not a word filter.
 */
export const RESERVED_HANDLES: ReadonlySet<string> = new Set([
  'admin',
  'administrator',
  'api',
  'auth',
  'help',
  'login',
  'logout',
  'me',
  'moderator',
  'null',
  'profile',
  'register',
  'riftroom',
  'root',
  'security',
  'settings',
  'support',
  'system',
  'undefined',
]);

/**
 * The canonical form of a handle (P-6). Surrounding whitespace is ignored and ASCII letters are lower-cased, so
 * `Anna_K` and `anna_k` are the same handle; nothing else is folded or transliterated. Any character outside
 * ASCII — Cyrillic, accented Latin, full-width `Ａ`, look-alikes — is rejected rather than mapped, so two
 * different inputs can never silently become one handle and no handle can imitate another.
 */
export function normalizeHandle(raw: string): Handle {
  const trimmed = raw.trim();
  // ASCII-only before lower-casing: toLowerCase() maps some non-ASCII letters (e.g. the Kelvin sign) to ASCII.
  if (!/^[\x21-\x7e]*$/.test(trimmed)) throw new InvalidHandleError();
  const handle = trimmed.toLowerCase();
  const valid =
    handle.length >= HANDLE_MIN_LENGTH &&
    handle.length <= HANDLE_MAX_LENGTH &&
    CANONICAL_HANDLE.test(handle) &&
    !RESERVED_HANDLES.has(handle);
  if (!valid) throw new InvalidHandleError();
  return handle as Handle;
}

/**
 * Format characters (Unicode Cf: bidi overrides and isolates, zero-width spaces, BOM…), controls (Cc), line and
 * paragraph separators, private use and unassigned code points — invisible or spoofing characters that have no
 * place in a name. One exception: ZERO WIDTH JOINER inside emoji sequences such as the woman-technologist emoji.
 */
const FORBIDDEN_IN_DISPLAY_NAME = /[\p{Cc}\p{Co}\p{Cn}\p{Zl}\p{Zp}]|(?!\u200D)\p{Cf}/u;

/**
 * The canonical form of a display name: any script — Ukrainian, Latin, emoji — in Unicode NFC (so `й` typed as
 * one code point and as `и` + combining breve are the same name), surrounding whitespace removed and inner
 * whitespace runs collapsed to one space. 2–40 characters (code points), the same bounds as the web form
 * (apps/web auth/domain/credentials.ts). Display names are not unique.
 */
export function normalizeDisplayName(raw: string): DisplayName {
  const name = raw.normalize('NFC').replace(/\s+/gu, ' ').trim();
  const length = [...name].length;
  const valid = length >= DISPLAY_NAME_MIN_LENGTH && length <= DISPLAY_NAME_MAX_LENGTH && !FORBIDDEN_IN_DISPLAY_NAME.test(name);
  if (!valid) throw new InvalidDisplayNameError();
  return name as DisplayName;
}

/** The input is not a valid handle. Carries no input: the caller already has it. */
export class InvalidHandleError extends Error {
  readonly code = 'USERS_INVALID_HANDLE';

  constructor() {
    super('Invalid handle');
    this.name = 'InvalidHandleError';
  }
}

/** Another user already has this handle (in any letter case). */
export class HandleTakenError extends Error {
  readonly code = 'USERS_HANDLE_TAKEN';

  constructor() {
    super('The handle is already taken');
    this.name = 'HandleTakenError';
  }
}

/** The input is not a valid display name. Carries no input: it could be personal data. */
export class InvalidDisplayNameError extends Error {
  readonly code = 'USERS_INVALID_DISPLAY_NAME';

  constructor() {
    super('Invalid display name');
    this.name = 'InvalidDisplayNameError';
  }
}
