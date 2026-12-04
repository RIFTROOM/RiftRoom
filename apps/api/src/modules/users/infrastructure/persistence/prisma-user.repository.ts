import { Inject, Injectable } from '@nestjs/common';
import { isUniqueConstraintViolation } from '../../../../platform/database/prisma-errors.js';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import { EmailAlreadyRegisteredError, type Email, type NewUser, type User, type UserId } from '../../domain/user.js';
import type { UserRepository } from '../../application/ports/user-repository.port.js';

/** The unique index on users.users(email), named in prisma/schema/users.prisma. */
const EMAIL_UNIQUE_INDEX = 'users_email_key';

/** Any RFC 9562 UUID in canonical text form; the column is `uuid`, so nothing else can be stored. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface UserRow {
  id: string;
  email: string;
  createdAt: Date;
}

/**
 * UserRepository over Prisma (B5: only infrastructure uses Prisma). Touches only models of the `users`
 * schema — `user` — which scripts/check-prisma-boundaries.mjs enforces (B6).
 *
 * Queries go through TransactionalPrisma: inside `UnitOfWork.run` they join that unit of work's
 * transaction, outside it they run on the one Nest-managed client.
 */
@Injectable()
export class PrismaUserRepository implements UserRepository {
  constructor(@Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma) {}

  async add({ id, email }: NewUser): Promise<User> {
    try {
      return toUser(await this.prisma.client.user.create({ data: { id, email } }));
    } catch (error) {
      // Only the e-mail index becomes a domain error; a clash of ids (a bug, not a user mistake) stays as it is.
      if (isUniqueConstraintViolation(error, EMAIL_UNIQUE_INDEX)) throw new EmailAlreadyRegisteredError();
      throw error;
    }
  }

  async findById(id: UserId): Promise<User | null> {
    // A malformed id cannot belong to anyone; asking PostgreSQL would fail on the uuid cast instead.
    if (!UUID.test(id)) return null;
    const row = await this.prisma.client.user.findUnique({ where: { id } });
    return row === null ? null : toUser(row);
  }

  async findByEmail(email: Email): Promise<User | null> {
    const row = await this.prisma.client.user.findUnique({ where: { email } });
    return row === null ? null : toUser(row);
  }
}

function toUser({ id, email, createdAt }: UserRow): User {
  // The column only ever receives normalised addresses (Email), so the brand is restored, not invented.
  return { id, email: email as Email, createdAt };
}
