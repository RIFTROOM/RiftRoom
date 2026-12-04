import { Module } from '@nestjs/common';
import { UsersPersistenceModule } from './infrastructure/users-persistence.module.js';

/**
 * The local composition root of `users` (ARCHITECTURE §5.6): wires the module's ports to adapters.
 *
 * Internal for now (Stage 5.6): no controllers, no facade, nothing exported — the repository is used only
 * inside the module and by its tests. AppModule does not import UsersModule yet, because that would
 * activate the database and make DATABASE_URL a start-up requirement; the API, /api/health and the demo
 * keep starting without one. `UsersFacade` and the import into AppModule come with Stage 6.
 */
@Module({
  imports: [UsersPersistenceModule],
})
export class UsersModule {}
