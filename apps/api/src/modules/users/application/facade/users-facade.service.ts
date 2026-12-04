import { Inject, Injectable } from '@nestjs/common';
import { ID_GENERATOR, type IdGenerator } from '../../../../shared/id-generator.js';
import { effectivePrivacy, type PrivacySettings } from '../../domain/privacy.js';
import { normalizeDisplayName, normalizeHandle } from '../../domain/profile.js';
import { normalizeEmail, type User } from '../../domain/user.js';
import { USER_REPOSITORY, type UserRepository } from '../ports/user-repository.port.js';
import {
  MAX_PUBLIC_PROFILES,
  TooManyProfilesRequestedError,
  type CreateUserInput,
  type PublicProfile,
  type UserAccount,
  type UsersFacade,
} from './users.facade.js';

/**
 * The implementation of UsersFacade (application layer: only `Injectable` / `Inject` from Nest — L5). Every
 * projection is built field by field from the domain object — never by spreading it — so a field added to the
 * account later cannot leak into a public projection by accident.
 */
@Injectable()
export class UsersFacadeService implements UsersFacade {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
  ) {}

  async create({ email, handle, displayName }: CreateUserInput): Promise<UserAccount> {
    // Validation first, all of it: nothing is stored for invalid input.
    const user = {
      email: normalizeEmail(email),
      profile: { handle: normalizeHandle(handle), displayName: normalizeDisplayName(displayName) },
    };
    return toAccount(await this.users.add({ id: this.ids.next(), ...user }));
  }

  async getById(id: string): Promise<UserAccount | null> {
    const user = await this.users.findById(id);
    return user === null ? null : toAccount(user);
  }

  async getPublicProfiles(ids: readonly string[]): Promise<PublicProfile[]> {
    const distinct = [...new Set(ids)];
    if (distinct.length > MAX_PUBLIC_PROFILES) throw new TooManyProfilesRequestedError();
    if (distinct.length === 0) return [];
    const found = new Map((await this.users.findProfiles(distinct)).map(({ id, profile }) => [id, profile]));
    return distinct.flatMap((id) => {
      const profile = found.get(id);
      return profile === undefined ? [] : [{ id, handle: profile.handle, displayName: profile.displayName }];
    });
  }

  async getPrivacy(id: string): Promise<PrivacySettings | null> {
    const user = await this.users.findById(id);
    if (user === null) return null;
    const { whoCanMessage, whoCanInvite, presenceVisibility } = effectivePrivacy(user.privacy);
    return { whoCanMessage, whoCanInvite, presenceVisibility };
  }
}

function toAccount({ id, email, role, status, emailVerifiedAt, createdAt, profile }: User): UserAccount {
  return {
    id,
    email,
    role,
    status,
    emailVerified: emailVerifiedAt !== null,
    createdAt,
    profile: profile === null ? null : { handle: profile.handle, displayName: profile.displayName },
  };
}
