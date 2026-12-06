import { Inject, Injectable } from '@nestjs/common';
import {
  EmailAlreadyRegisteredError,
  HandleTakenError,
  InvalidDisplayNameError,
  InvalidEmailError,
  InvalidHandleError,
  USERS_FACADE,
  type UsersFacade,
} from '../../../users/index.js';
import {
  AccountEmailTakenError,
  AccountFieldInvalidError,
  AccountHandleTakenError,
  type AccountProfile,
  type AccountStanding,
  type AccountSummary,
  type NewAccount,
  type UserDirectory,
} from '../../application/ports/user-directory.port.js';

/**
 * UserDirectory over the `users` module's facade — the adapter to another module's public API that rule B2
 * allows in `infrastructure/modules` (graph ARCHITECTURE §5.3: auth → users). Reads the private account and passes
 * on only what `auth` needs; turns the `users` errors into the port's own.
 */
@Injectable()
export class UsersDirectoryAdapter implements UserDirectory {
  constructor(@Inject(USERS_FACADE) private readonly users: UsersFacade) {}

  async standingOf(userId: string): Promise<AccountStanding> {
    const account = await this.users.getById(userId);
    return account === null ? 'unknown' : account.status;
  }

  normalizeNewAccount(account: NewAccount): NewAccount {
    return translated(() => this.users.normalizeNewAccount(account));
  }

  canonicalEmail(email: string): string | null {
    return this.users.canonicalEmail(email);
  }

  isHandleAvailable(handle: string): Promise<boolean> {
    return translatedAsync(() => this.users.isHandleAvailable(handle));
  }

  async createAccount(account: NewAccount): Promise<string> {
    return (await translatedAsync(() => this.users.create(account))).id;
  }

  async findByEmail(email: string): Promise<AccountSummary | null> {
    const account = await this.users.getByEmail(email);
    return account === null ? null : { id: account.id, email: account.email, standing: account.status, emailVerified: account.emailVerified };
  }

  async findById(userId: string): Promise<AccountSummary | null> {
    const account = await this.users.getById(userId);
    return account === null ? null : { id: account.id, email: account.email, standing: account.status, emailVerified: account.emailVerified };
  }

  async findProfile(userId: string): Promise<AccountProfile | null> {
    // The public projection of `users` (id, handle, display name) — never the private account.
    const [profile] = await this.users.getPublicProfiles([userId]);
    return profile === undefined ? null : { handle: profile.handle, displayName: profile.displayName };
  }

  async markEmailVerified(userId: string, at: Date): Promise<void> {
    await this.users.markEmailVerified(userId, at);
  }
}

function translate(error: unknown): unknown {
  if (error instanceof InvalidEmailError) return new AccountFieldInvalidError('email');
  if (error instanceof InvalidHandleError) return new AccountFieldInvalidError('handle');
  if (error instanceof InvalidDisplayNameError) return new AccountFieldInvalidError('displayName');
  if (error instanceof EmailAlreadyRegisteredError) return new AccountEmailTakenError();
  if (error instanceof HandleTakenError) return new AccountHandleTakenError();
  return error;
}

function translated<T>(call: () => T): T {
  try {
    return call();
  } catch (error) {
    throw translate(error);
  }
}

async function translatedAsync<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw translate(error);
  }
}
