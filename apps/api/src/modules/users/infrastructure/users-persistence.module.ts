import { Module } from '@nestjs/common';
import { UnitOfWorkModule } from '../../../platform/database/unit-of-work.module.js';
import { USER_REPOSITORY, type UserRepository } from '../application/ports/user-repository.port.js';
import { PrismaUserRepository } from './persistence/prisma-user.repository.js';

/**
 * Explicit activation of the database for `users` (B5): importing UnitOfWorkModule — and through it
 * DatabaseModule — happens here, in the module's infrastructure, never in AppModule.
 *
 * Binds the port to its adapter. `useExisting` keeps one instance, and the typed factory makes the
 * compiler check that the adapter really is a UserRepository (L7).
 */
@Module({
  imports: [UnitOfWorkModule],
  providers: [
    PrismaUserRepository,
    { provide: USER_REPOSITORY, inject: [PrismaUserRepository], useFactory: (adapter: PrismaUserRepository): UserRepository => adapter },
  ],
  exports: [USER_REPOSITORY],
})
export class UsersPersistenceModule {}
