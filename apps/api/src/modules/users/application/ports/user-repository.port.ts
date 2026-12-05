import type { Handle, Profile } from '../../domain/profile.js';
import type { Email, NewUser, User, UserId } from '../../domain/user.js';

/** Nest token of the port; `infrastructure/users-persistence.module.ts` binds it to the Prisma adapter. */
export const USER_REPOSITORY = Symbol('USER_REPOSITORY');

/** Only the public part of an account: what UsersFacade.getPublicProfiles is built from. */
export interface StoredProfile {
  readonly id: UserId;
  readonly profile: Profile;
}

/**
 * Persistence of accounts with their profile and privacy settings (ARCHITECTURE §8, `*Repository`).
 * Implemented by PrismaUserRepository (infrastructure, only models of the `users` schema — B6) and by an
 * in-memory adapter in the module's tests; both pass the same contract suite (tests/user-repository.contract.ts,
 * L7).
 *
 * Inside `UnitOfWork.run` the adapter takes part in the ambient transaction.
 */
export interface UserRepository {
  /**
   * Stores a new account — the user, its profile and the default privacy settings — atomically, and returns it.
   * Throws EmailAlreadyRegisteredError if another user has the e-mail, HandleTakenError if another user has the
   * handle — also when two requests race for it (the database decides); then nothing is stored.
   */
  add(user: NewUser): Promise<User>;
  findById(id: UserId): Promise<User | null>;
  findByEmail(email: Email): Promise<User | null>;
  findByHandle(handle: Handle): Promise<User | null>;
  /**
   * The profiles of those of `ids` that have one, in no particular order. Reads nothing private: no e-mail,
   * role, status, verification or privacy. Malformed and unknown ids are skipped.
   */
  findProfiles(ids: readonly UserId[]): Promise<StoredProfile[]>;
  /**
   * Marks the e-mail address of the user as verified at `at`, unless it already is (the first time is kept).
   * Resolves to whether this call marked it: false for an already verified, unknown or malformed id.
   */
  markEmailVerified(id: UserId, at: Date): Promise<boolean>;
}
