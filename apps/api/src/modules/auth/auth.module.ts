import { Module } from '@nestjs/common';
import { SessionCookieModule } from '../../platform/http/session/session-cookie.module.js';
import { RuntimeModule } from '../../platform/runtime/runtime.module.js';
import { SESSION_VALIDATOR, type SessionValidator } from '../../shared/session-validator.js';
import { CredentialsService } from './application/credentials.service.js';
import { AuthFacadeService } from './application/facade/auth-facade.service.js';
import { AUTH_FACADE, type AuthFacade } from './application/facade/auth.facade.js';
import { SessionsService } from './application/sessions.service.js';
import { AuthPersistenceModule } from './infrastructure/auth-persistence.module.js';
import { UsersDirectoryModule } from './infrastructure/modules/users-directory.module.js';
import { SessionSocketsModule } from './infrastructure/realtime/session-sockets.module.js';

/**
 * The local composition root of `auth` (ARCHITECTURE §5.6). Exports the facade, the platform's SessionValidator
 * port (so `@UseGuards(SessionGuard)` works in any module that imports AuthModule) and the session cookie
 * configuration.
 *
 * Stage 6.2 adds no controller: sign-up, sign-in and sign-out endpoints come with Stage 6.3–6.4. AppModule does
 * not import AuthModule yet — that would make DATABASE_URL and REDIS_URL start-up requirements; the API,
 * /api/health and the demo keep starting without them.
 */
@Module({
  imports: [AuthPersistenceModule, UsersDirectoryModule, RuntimeModule, SessionCookieModule, SessionSocketsModule],
  providers: [
    SessionsService,
    CredentialsService,
    AuthFacadeService,
    { provide: AUTH_FACADE, inject: [AuthFacadeService], useFactory: (facade: AuthFacadeService): AuthFacade => facade },
    { provide: SESSION_VALIDATOR, inject: [AuthFacadeService], useFactory: (facade: AuthFacadeService): SessionValidator => facade },
  ],
  exports: [AUTH_FACADE, SESSION_VALIDATOR, SessionCookieModule],
})
export class AuthModule {}
