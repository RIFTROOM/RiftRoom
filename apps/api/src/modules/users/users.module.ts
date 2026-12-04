import { Module } from '@nestjs/common';
import { RuntimeModule } from '../../platform/runtime/runtime.module.js';
import { UsersFacadeService } from './application/facade/users-facade.service.js';
import { USERS_FACADE, type UsersFacade } from './application/facade/users.facade.js';
import { UsersPersistenceModule } from './infrastructure/users-persistence.module.js';

/**
 * The local composition root of `users` (ARCHITECTURE §5.6): wires the module's ports to adapters and exports
 * only the facade (USERS_FACADE).
 *
 * No controllers yet (Stage 6.1): profiles get endpoints with the auth flows of Stage 6.3+. AppModule does not
 * import UsersModule yet, because that would activate the database and make DATABASE_URL a start-up
 * requirement; the API, /api/health and the demo keep starting without one. Another module that needs users
 * imports UsersModule in its own `<module>.module.ts` (B2) and injects USERS_FACADE in its infrastructure.
 */
@Module({
  imports: [UsersPersistenceModule, RuntimeModule],
  providers: [
    UsersFacadeService,
    { provide: USERS_FACADE, inject: [UsersFacadeService], useFactory: (facade: UsersFacadeService): UsersFacade => facade },
  ],
  exports: [USERS_FACADE],
})
export class UsersModule {}
