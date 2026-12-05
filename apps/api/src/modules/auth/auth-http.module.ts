import { Module } from '@nestjs/common';
import { RuntimeModule } from '../../platform/runtime/runtime.module.js';
import { RegistrationService } from './application/registration.service.js';
import { RegistrationController } from './inbound/http/registration.controller.js';
import { AuthPersistenceModule } from './infrastructure/auth-persistence.module.js';
import { VerificationMailModule } from './infrastructure/mail/verification-mail.module.js';
import { UsersDirectoryModule } from './infrastructure/modules/users-directory.module.js';

/**
 * The composition root of the auth endpoints (ARCHITECTURE §5.6), Stage 6.3: registration and e-mail verification
 * (inbound/http/registration.controller.ts). Activates PostgreSQL, Redis and mail through the module's
 * infrastructure. AppModule imports it only with RIFTROOM_AUTH_HTTP=enabled; sign-in and sign-out (Stage 6.4) are
 * not here yet.
 */
@Module({
  imports: [AuthPersistenceModule, UsersDirectoryModule, VerificationMailModule, RuntimeModule],
  controllers: [RegistrationController],
  providers: [RegistrationService],
})
export class AuthHttpModule {}
