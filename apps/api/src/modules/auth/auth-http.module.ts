import { Module } from '@nestjs/common';
import { SessionCookieModule } from '../../platform/http/session/session-cookie.module.js';
import { RuntimeModule } from '../../platform/runtime/runtime.module.js';
import { CredentialsService } from './application/credentials.service.js';
import { LoginService } from './application/login.service.js';
import { SessionsService } from './application/sessions.service.js';
import { LoginController } from './inbound/http/login.controller.js';
import { RegistrationService } from './application/registration.service.js';
import { RegistrationController } from './inbound/http/registration.controller.js';
import { AuthPersistenceModule } from './infrastructure/auth-persistence.module.js';
import { VerificationMailModule } from './infrastructure/mail/verification-mail.module.js';
import { UsersDirectoryModule } from './infrastructure/modules/users-directory.module.js';

/**
 * The composition root of the auth endpoints (ARCHITECTURE §5.6), Stage 6.3: registration and e-mail verification
 * (inbound/http/registration.controller.ts). Activates PostgreSQL, Redis and mail through the module's
 * infrastructure. AppModule imports it only with RIFTROOM_AUTH_HTTP=enabled.
 */
@Module({
  imports: [AuthPersistenceModule, UsersDirectoryModule, VerificationMailModule, RuntimeModule, SessionCookieModule],
  controllers: [RegistrationController, LoginController],
  providers: [RegistrationService, CredentialsService, SessionsService, LoginService],
})
export class AuthHttpModule {}
