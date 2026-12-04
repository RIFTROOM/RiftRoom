import type { Email, NewUser, User, UserId } from '../../domain/user.js';

/** Nest token of the port; `users.module.ts` binds it to the Prisma adapter. */
export const USER_REPOSITORY = Symbol('USER_REPOSITORY');

/**
 * Persistence of users (ARCHITECTURE §8, `*Repository`). Implemented by PrismaUserRepository
 * (infrastructure, only models of the `users` schema — B6) and by an in-memory adapter in the module's
 * tests; both pass the same contract suite (tests/user-repository.contract.ts, L7).
 *
 * Inside `UnitOfWork.run` the adapter takes part in the ambient transaction.
 */
export interface UserRepository {
  /**
   * Stores a new user and returns it with its `createdAt`. Throws EmailAlreadyRegisteredError if another
   * user has the e-mail — also when two requests race for it (the database decides).
   */
  add(user: NewUser): Promise<User>;
  findById(id: UserId): Promise<User | null>;
  findByEmail(email: Email): Promise<User | null>;
}
