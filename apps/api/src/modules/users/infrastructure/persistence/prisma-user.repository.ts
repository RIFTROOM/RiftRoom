import { Inject, Injectable } from '@nestjs/common';
import { isUniqueConstraintViolation } from '../../../../platform/database/prisma-errors.js';
import { TransactionalPrisma } from '../../../../platform/database/transactional-prisma.js';
import type { PrivacySettings } from '../../domain/privacy.js';
import { HandleTakenError, type DisplayName, type Handle, type Profile } from '../../domain/profile.js';
import { EmailAlreadyRegisteredError, type Email, type NewUser, type User, type UserId, type UserRole, type UserStatus } from '../../domain/user.js';
import type { StoredProfile, UserRepository } from '../../application/ports/user-repository.port.js';

/** Unique indexes named in prisma/schema/users.prisma. */
const EMAIL_UNIQUE_INDEX = 'users_email_key';
const HANDLE_UNIQUE_INDEX = 'profiles_handle_key';

/** Any RFC 9562 UUID in canonical text form; the columns are `uuid`, so nothing else can be stored. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The account with its optional profile and privacy row — the one shape every read loads. */
const WITH_PROFILE_AND_PRIVACY = { profile: true, privacy: true } as const;

interface UserRow {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: Date | null;
  createdAt: Date;
  profile: { handle: string; displayName: string } | null;
  privacy: PrivacySettings | null;
}

/**
 * UserRepository over Prisma (B5: only infrastructure uses Prisma). Touches only models of the `users`
 * schema — `user`, `profile`, `privacy` — which scripts/check-prisma-boundaries.mjs enforces (B6).
 *
 * Queries go through TransactionalPrisma: inside `UnitOfWork.run` they join that unit of work's
 * transaction, outside it they run on the one Nest-managed client.
 */
@Injectable()
export class PrismaUserRepository implements UserRepository {
  constructor(@Inject(TransactionalPrisma) private readonly prisma: TransactionalPrisma) {}

  async add({ id, email, profile }: NewUser): Promise<User> {
    try {
      // One INSERT per table, in one transaction (a nested write): all three rows or none.
      const row = await this.prisma.client.user.create({
        data: {
          id,
          email,
          profile: { create: { handle: profile.handle, displayName: profile.displayName } },
          // The column defaults are DEFAULT_PRIVACY (domain/privacy.ts).
          privacy: { create: {} },
        },
        include: WITH_PROFILE_AND_PRIVACY,
      });
      return toUser(row);
    } catch (error) {
      // Only the named indexes become domain errors; a clash of ids (a bug, not a user mistake) stays as it is.
      if (isUniqueConstraintViolation(error, EMAIL_UNIQUE_INDEX)) throw new EmailAlreadyRegisteredError();
      if (isUniqueConstraintViolation(error, HANDLE_UNIQUE_INDEX)) throw new HandleTakenError();
      throw error;
    }
  }

  async findById(id: UserId): Promise<User | null> {
    // A malformed id cannot belong to anyone; asking PostgreSQL would fail on the uuid cast instead.
    if (!UUID.test(id)) return null;
    const row = await this.prisma.client.user.findUnique({ where: { id }, include: WITH_PROFILE_AND_PRIVACY });
    return row === null ? null : toUser(row);
  }

  async findByEmail(email: Email): Promise<User | null> {
    const row = await this.prisma.client.user.findUnique({ where: { email }, include: WITH_PROFILE_AND_PRIVACY });
    return row === null ? null : toUser(row);
  }

  async findByHandle(handle: Handle): Promise<User | null> {
    const found = await this.prisma.client.profile.findUnique({ where: { handle }, select: { userId: true } });
    return found === null ? null : this.findById(found.userId);
  }

  async findProfiles(ids: readonly UserId[]): Promise<StoredProfile[]> {
    const valid = ids.filter((id) => UUID.test(id));
    if (valid.length === 0) return [];
    // Only public columns are selected: the account's private fields are never even read for this.
    const rows = await this.prisma.client.profile.findMany({
      where: { userId: { in: valid } },
      select: { userId: true, handle: true, displayName: true },
    });
    return rows.map(({ userId, handle, displayName }) => ({ id: userId, profile: toProfile({ handle, displayName }) }));
  }

  async markEmailVerified(id: UserId, at: Date): Promise<boolean> {
    if (!UUID.test(id)) return false;
    // One conditional UPDATE: of two concurrent calls exactly one changes the row (the other waits for its lock,
    // then finds the column set), so the first verification time is never overwritten.
    const { count } = await this.prisma.client.user.updateMany({ where: { id, emailVerifiedAt: null }, data: { emailVerifiedAt: at } });
    return count === 1;
  }
}

function toUser({ id, email, role, status, emailVerifiedAt, createdAt, profile, privacy }: UserRow): User {
  return {
    id,
    // The column only ever receives normalised addresses (Email), so the brand is restored, not invented.
    email: email as Email,
    role,
    status,
    emailVerifiedAt,
    createdAt,
    profile: profile === null ? null : toProfile(profile),
    privacy:
      privacy === null
        ? null
        : { whoCanMessage: privacy.whoCanMessage, whoCanInvite: privacy.whoCanInvite, presenceVisibility: privacy.presenceVisibility },
  };
}

function toProfile({ handle, displayName }: { handle: string; displayName: string }): Profile {
  // CHECK constraints on users.profiles admit only canonical values, so the brands are restored, not invented.
  return { handle: handle as Handle, displayName: displayName as DisplayName };
}
