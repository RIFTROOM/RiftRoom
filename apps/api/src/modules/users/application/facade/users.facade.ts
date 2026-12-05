import type { PrivacySettings } from '../../domain/privacy.js';
import type { UserRole, UserStatus } from '../../domain/user.js';

/*
 * The public API of the `users` module for other backend modules (ARCHITECTURE §5.1, §5.3): an interface, its
 * Nest token and plain projections. No Prisma type, no domain brand and no persistence detail appears here.
 *
 * Two projections, by audience:
 * - PublicProfile — what anyone may see about a user: id, handle, display name. Nothing private, ever.
 * - UserAccount — the private account, for trusted backend modules acting for the system or for the user
 *   themself (auth: may this user get a session?). Never sent to another user as it is.
 */

/** What anyone may see about a user. Exactly these three fields — tests check that nothing else leaks in. */
export interface PublicProfile {
  readonly id: string;
  readonly handle: string;
  readonly displayName: string;
}

/** The private account. For trusted backend modules only; never a response to another user. */
export interface UserAccount {
  readonly id: string;
  readonly email: string;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly emailVerified: boolean;
  readonly createdAt: Date;
  /** Null for users created before Stage 6.1, who have not chosen a handle yet. */
  readonly profile: { readonly handle: string; readonly displayName: string } | null;
}

/** A new account (registration, Stage 6.3). Raw input: the module normalises and validates it. */
export interface CreateUserInput {
  readonly email: string;
  readonly handle: string;
  readonly displayName: string;
}

export type { PrivacySettings };

/** Most ids getPublicProfiles accepts in one call (SECURITY §6, bounded bulk operations). */
export const MAX_PUBLIC_PROFILES = 100;

export interface UsersFacade {
  /**
   * Creates an active, unverified account with its profile and the default privacy settings. Throws
   * InvalidEmailError, InvalidHandleError or InvalidDisplayNameError for invalid input, and
   * EmailAlreadyRegisteredError or HandleTakenError (in any letter case) when taken; nothing is stored then.
   */
  create(input: CreateUserInput): Promise<UserAccount>;
  /** The private account, or null for an unknown or malformed id. */
  getById(id: string): Promise<UserAccount | null>;
  /**
   * Public profiles of the given users (at most MAX_PUBLIC_PROFILES distinct ids, otherwise
   * TooManyProfilesRequestedError), in the order of the first appearance of each id. Users without a profile and
   * unknown or malformed ids are left out.
   */
  getPublicProfiles(ids: readonly string[]): Promise<PublicProfile[]>;
  /** The privacy settings in force (the defaults when the user never stored any), or null for an unknown user. */
  getPrivacy(id: string): Promise<PrivacySettings | null>;
  /**
   * The canonical form of a new account's fields, exactly as `create` would store them — validation only,
   * nothing is read or stored. Throws InvalidEmailError, InvalidHandleError or InvalidDisplayNameError (checked
   * in that order). Lets a caller validate before costly work (hashing a password) and key limits on the
   * canonical e-mail address.
   */
  normalizeNewAccount(input: CreateUserInput): CreateUserInput;
  /** The canonical form of an e-mail address, or null when it is not one (nothing is read). */
  canonicalEmail(email: string): string | null;
  /** The private account with this e-mail address in any letter case, or null (also for a malformed address). */
  getByEmail(email: string): Promise<UserAccount | null>;
  /** Whether nobody has this handle, in any letter case. Throws InvalidHandleError for an invalid handle. */
  isHandleAvailable(handle: string): Promise<boolean>;
  /**
   * Marks the account's e-mail address as verified at `at` (e-mail verification, Stage 6.3). Idempotent: an
   * already verified account keeps its first time. Resolves to whether this call marked it.
   */
  markEmailVerified(id: string, at: Date): Promise<boolean>;
}

/** Nest token of the facade; UsersModule exports it. */
export const USERS_FACADE = Symbol('UsersFacade');

/** getPublicProfiles was asked for more than MAX_PUBLIC_PROFILES users. */
export class TooManyProfilesRequestedError extends Error {
  readonly code = 'USERS_TOO_MANY_PROFILES_REQUESTED';

  constructor() {
    super(`At most ${MAX_PUBLIC_PROFILES} public profiles can be requested at once`);
    this.name = 'TooManyProfilesRequestedError';
  }
}
