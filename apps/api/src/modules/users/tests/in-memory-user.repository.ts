import { DEFAULT_PRIVACY } from '../domain/privacy.js';
import { HandleTakenError, type Handle } from '../domain/profile.js';
import { EmailAlreadyRegisteredError, type Email, type NewUser, type User, type UserId } from '../domain/user.js';
import type { StoredProfile, UserRepository } from '../application/ports/user-repository.port.js';

/**
 * In-memory UserRepository for unit tests of the module's use cases (ARCHITECTURE §8). Test code only —
 * never bound in users.module.ts. Passes the same contract suite as the Prisma adapter.
 */
export class InMemoryUserRepository implements UserRepository {
  private readonly byId = new Map<UserId, User>();

  add({ id, email, profile }: NewUser): Promise<User> {
    const users = [...this.byId.values()];
    if (users.some((user) => user.email === email)) return Promise.reject(new EmailAlreadyRegisteredError());
    if (users.some((user) => user.profile?.handle === profile.handle)) return Promise.reject(new HandleTakenError());
    // Like a primary key: a clash of ids is a bug in the caller, not a domain error.
    if (this.byId.has(id)) return Promise.reject(new Error('Duplicate user id'));
    const user: User = {
      id,
      email,
      role: 'user',
      status: 'active',
      emailVerifiedAt: null,
      createdAt: new Date(),
      profile,
      privacy: DEFAULT_PRIVACY,
    };
    this.byId.set(id, user);
    return Promise.resolve(user);
  }

  /** Test set-up only: an account as Stage 5 stored it — no profile, no privacy row. */
  seedWithoutProfile(id: UserId, email: Email): User {
    const user: User = { id, email, role: 'user', status: 'active', emailVerifiedAt: null, createdAt: new Date(), profile: null, privacy: null };
    this.byId.set(id, user);
    return user;
  }

  findById(id: UserId): Promise<User | null> {
    return Promise.resolve(this.byId.get(id) ?? null);
  }

  findByEmail(email: Email): Promise<User | null> {
    return Promise.resolve([...this.byId.values()].find((user) => user.email === email) ?? null);
  }

  findByHandle(handle: Handle): Promise<User | null> {
    return Promise.resolve([...this.byId.values()].find((user) => user.profile?.handle === handle) ?? null);
  }

  markEmailVerified(id: UserId, at: Date): Promise<boolean> {
    const user = this.byId.get(id);
    if (user === undefined || user.emailVerifiedAt !== null) return Promise.resolve(false);
    this.byId.set(id, { ...user, emailVerifiedAt: at });
    return Promise.resolve(true);
  }

  findProfiles(ids: readonly UserId[]): Promise<StoredProfile[]> {
    return Promise.resolve(
      ids.flatMap((id) => {
        const profile = this.byId.get(id)?.profile;
        return profile === undefined || profile === null ? [] : [{ id, profile }];
      }),
    );
  }
}
