import { EmailAlreadyRegisteredError, type Email, type NewUser, type User, type UserId } from '../domain/user.js';
import type { UserRepository } from '../application/ports/user-repository.port.js';

/**
 * In-memory UserRepository for unit tests of the module's use cases (ARCHITECTURE §8). Test code only —
 * never bound in users.module.ts. Passes the same contract suite as the Prisma adapter.
 */
export class InMemoryUserRepository implements UserRepository {
  private readonly byId = new Map<UserId, User>();

  add({ id, email }: NewUser): Promise<User> {
    if ([...this.byId.values()].some((user) => user.email === email)) return Promise.reject(new EmailAlreadyRegisteredError());
    // Like a primary key: a clash of ids is a bug in the caller, not a domain error.
    if (this.byId.has(id)) return Promise.reject(new Error('Duplicate user id'));
    const user: User = { id, email, createdAt: new Date() };
    this.byId.set(id, user);
    return Promise.resolve(user);
  }

  findById(id: UserId): Promise<User | null> {
    return Promise.resolve(this.byId.get(id) ?? null);
  }

  findByEmail(email: Email): Promise<User | null> {
    return Promise.resolve([...this.byId.values()].find((user) => user.email === email) ?? null);
  }
}
