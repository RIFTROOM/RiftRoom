/** Nest token of the port. */
export const USER_DIRECTORY = Symbol('UserDirectory');

/** Whether a user may hold credentials and sessions. */
export type AccountStanding = 'active' | 'suspended' | 'unknown';

/**
 * What `auth` needs to know about users (ARCHITECTURE §8: `UserDirectoryPort`). Implemented in
 * infrastructure/modules over UsersFacade — the only place `auth` touches the `users` module (B2, B3).
 */
export interface UserDirectory {
  standingOf(userId: string): Promise<AccountStanding>;
}
