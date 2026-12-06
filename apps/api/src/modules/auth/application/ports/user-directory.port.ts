/** Nest token of the port. */
export const USER_DIRECTORY = Symbol('UserDirectory');

/** Whether a user may hold credentials and sessions. */
export type AccountStanding = 'active' | 'suspended' | 'unknown';

/** The fields of a new account, in their canonical form after `normalizeNewAccount`. */
export interface NewAccount {
  readonly email: string;
  readonly handle: string;
  readonly displayName: string;
}

/** What registration, verification, sign-in and password reset need to know about an existing account. */
export interface AccountSummary {
  readonly id: string;
  /** The canonical e-mail address — only ever used as a mail recipient, never logged or returned. */
  readonly email: string;
  readonly standing: Exclude<AccountStanding, 'unknown'>;
  readonly emailVerified: boolean;
}

/** The public profile of an account — what the session state shows its owner (Stage 6.7). */
export interface AccountProfile {
  readonly handle: string;
  readonly displayName: string;
}

/**
 * What `auth` needs to know about users (ARCHITECTURE §8: `UserDirectoryPort`). Implemented in
 * infrastructure/modules over UsersFacade — the only place `auth` touches the `users` module (B2, B3). The adapter
 * turns the `users` module's errors into the errors below, so the application never depends on that module's code.
 */
export interface UserDirectory {
  standingOf(userId: string): Promise<AccountStanding>;
  /** Canonical fields, validated; nothing is read or stored. Throws AccountFieldInvalidError. */
  normalizeNewAccount(account: NewAccount): NewAccount;
  /** The canonical form of an e-mail address, or null when it is not one. */
  canonicalEmail(email: string): string | null;
  /** Whether nobody has the handle (in any letter case). Throws AccountFieldInvalidError for an invalid one. */
  isHandleAvailable(handle: string): Promise<boolean>;
  /**
   * Creates an active, unverified account and returns its id. Throws AccountEmailTakenError or
   * AccountHandleTakenError when taken — also when a concurrent request took it first.
   */
  createAccount(account: NewAccount): Promise<string>;
  findByEmail(email: string): Promise<AccountSummary | null>;
  /** Read inside the caller's unit of work: after a lock, it sees what committed before the lock was granted. */
  findById(userId: string): Promise<AccountSummary | null>;
  /** The public profile (handle, display name) of an account, or null when there is none. */
  findProfile(userId: string): Promise<AccountProfile | null>;
  /** Marks the e-mail address verified at `at`, unless it already is. */
  markEmailVerified(userId: string, at: Date): Promise<void>;
}

export type AccountField = 'email' | 'handle' | 'displayName';

/** A field of a new account is invalid. Carries the field's name, never its value. */
export class AccountFieldInvalidError extends Error {
  readonly code = 'AUTH_ACCOUNT_FIELD_INVALID';

  constructor(readonly field: AccountField) {
    super(`Invalid account field: ${field}`);
    this.name = 'AccountFieldInvalidError';
  }
}

/** Another account has the e-mail address. Carries no address. */
export class AccountEmailTakenError extends Error {
  readonly code = 'AUTH_ACCOUNT_EMAIL_TAKEN';

  constructor() {
    super('The e-mail address already has an account');
    this.name = 'AccountEmailTakenError';
  }
}

/** Another account has the handle. Carries no handle. */
export class AccountHandleTakenError extends Error {
  readonly code = 'AUTH_ACCOUNT_HANDLE_TAKEN';

  constructor() {
    super('The handle is taken');
    this.name = 'AccountHandleTakenError';
  }
}
