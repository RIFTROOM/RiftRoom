/*
 * Public API of the `users` module (B1: other modules may import only this file; B2: only from their
 * infrastructure and their `<module>.module.ts`). The Nest module, the facade with its token and plain
 * projection types, and the domain errors callers of `create` handle. No Prisma type, no repository.
 */
export { UsersModule } from './users.module.js';
export {
  MAX_PUBLIC_PROFILES,
  TooManyProfilesRequestedError,
  USERS_FACADE,
  type CreateUserInput,
  type PrivacySettings,
  type PublicProfile,
  type UserAccount,
  type UsersFacade,
} from './application/facade/users.facade.js';
export { HandleTakenError, InvalidDisplayNameError, InvalidHandleError } from './domain/profile.js';
export { EmailAlreadyRegisteredError, InvalidEmailError } from './domain/user.js';
