import { Module } from '@nestjs/common';
import { UsersModule } from '../../../users/index.js';
import { USER_DIRECTORY, type UserDirectory } from '../../application/ports/user-directory.port.js';
import { UsersDirectoryAdapter } from './users-directory.adapter.js';

/** The UserDirectory port over UsersModule's facade (B2: the import of another module's index from infrastructure). */
@Module({
  imports: [UsersModule],
  providers: [
    UsersDirectoryAdapter,
    { provide: USER_DIRECTORY, inject: [UsersDirectoryAdapter], useFactory: (a: UsersDirectoryAdapter): UserDirectory => a },
  ],
  exports: [USER_DIRECTORY],
})
export class UsersDirectoryModule {}
