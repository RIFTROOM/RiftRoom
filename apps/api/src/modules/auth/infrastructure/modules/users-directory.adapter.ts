import { Inject, Injectable } from '@nestjs/common';
import { USERS_FACADE, type UsersFacade } from '../../../users/index.js';
import type { AccountStanding, UserDirectory } from '../../application/ports/user-directory.port.js';

/**
 * UserDirectory over the `users` module's facade — the adapter to another module's public API that rule B2
 * allows in `infrastructure/modules` (graph ARCHITECTURE §5.3: auth → users). Reads the private account, uses
 * only its status.
 */
@Injectable()
export class UsersDirectoryAdapter implements UserDirectory {
  constructor(@Inject(USERS_FACADE) private readonly users: UsersFacade) {}

  async standingOf(userId: string): Promise<AccountStanding> {
    const account = await this.users.getById(userId);
    return account === null ? 'unknown' : account.status;
  }
}
