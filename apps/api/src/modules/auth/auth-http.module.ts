import { Module } from '@nestjs/common';
import { SessionCookieModule } from '../../platform/http/session/session-cookie.module.js';
import { RuntimeModule } from '../../platform/runtime/runtime.module.js';
import { SESSION_VALIDATOR, type SessionValidator } from '../../shared/session-validator.js';
import { CredentialsService } from './application/credentials.service.js';
import { AuthFacadeService } from './application/facade/auth-facade.service.js';
import { LoginService } from './application/login.service.js';
import { PasswordResetService } from './application/password-reset.service.js';
import { SessionManagementService } from './application/session-management.service.js';
import { SessionStateService } from './application/session-state.service.js';
import { SessionsService } from './application/sessions.service.js';
import { LoginController } from './inbound/http/login.controller.js';
import { PasswordResetController } from './inbound/http/password-reset.controller.js';
import { RegistrationService } from './application/registration.service.js';
import { RegistrationController } from './inbound/http/registration.controller.js';
import { SessionStateController } from './inbound/http/session-state.controller.js';
import { SessionsController } from './inbound/http/sessions.controller.js';
import { AuthPersistenceModule } from './infrastructure/auth-persistence.module.js';
import { AuthMailModule } from './infrastructure/mail/auth-mail.module.js';
import { UsersDirectoryModule } from './infrastructure/modules/users-directory.module.js';
import { SessionSocketsModule } from './infrastructure/realtime/session-sockets.module.js';

/**
 * The composition root of the auth endpoints (ARCHITECTURE §5.6): registration and e-mail verification (Stage 6.3,
 * inbound/http/registration.controller.ts), sign-in and sign-out (Stage 6.4, login.controller.ts), password reset
 * (Stage 6.5, password-reset.controller.ts), session management (Stage 6.6, sessions.controller.ts — behind SessionGuard,
 * so the SessionValidator port is bound here to AuthFacadeService: verified, active accounts only), the read-only session
 * state for the web app (Stage 6.7, session-state.controller.ts — no guard; anonymous and unverified callers get their
 * state). Every revocation also disconnects the revoked sessions' sockets (Stage 7.5, SessionSocketsModule). Activates PostgreSQL, Redis and mail through the module's infrastructure. AppModule imports it only with RIFTROOM_AUTH_HTTP=enabled.
 */
@Module({
  imports: [AuthPersistenceModule, UsersDirectoryModule, AuthMailModule, RuntimeModule, SessionCookieModule, SessionSocketsModule],
  controllers: [RegistrationController, LoginController, PasswordResetController, SessionsController, SessionStateController],
  providers: [
    RegistrationService,
    CredentialsService,
    SessionsService,
    LoginService,
    PasswordResetService,
    SessionManagementService,
    SessionStateService,
    AuthFacadeService,
    { provide: SESSION_VALIDATOR, inject: [AuthFacadeService], useFactory: (facade: AuthFacadeService): SessionValidator => facade },
  ],
  // For the realtime handshake (Stage 7.1, AuthRealtimeModule): the same validator and cookie configuration as SessionGuard's.
  exports: [SESSION_VALIDATOR, SessionCookieModule],
})
export class AuthHttpModule {}
