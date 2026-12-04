import { Module } from '@nestjs/common';
import { UnitOfWorkModule } from '../../../platform/database/unit-of-work.module.js';
import { RedisModule } from '../../../platform/redis/redis.module.js';
import { CREDENTIAL_REPOSITORY, type CredentialRepository } from '../application/ports/credential-repository.port.js';
import { PASSWORD_HASHER, type PasswordHasher } from '../application/ports/password-hasher.port.js';
import { SESSION_CACHE, type SessionCache } from '../application/ports/session-cache.port.js';
import { SESSION_REPOSITORY, type SessionRepository } from '../application/ports/session-repository.port.js';
import { SESSION_TOKENS, type SessionTokens } from '../application/ports/session-tokens.port.js';
import { PrismaCredentialRepository } from './persistence/prisma-credential.repository.js';
import { PrismaSessionRepository } from './persistence/prisma-session.repository.js';
import { RedisSessionCache } from './redis/redis-session-cache.js';
import { Argon2idPasswordHasher } from './security/argon2id-password-hasher.js';
import { CryptoSessionTokens } from './security/crypto-session-tokens.js';

/**
 * Explicit activation of the database and Redis for `auth` (B5, B7) — here, in the module's infrastructure,
 * never in AppModule — and the binding of every technical port to its adapter. The typed factories make the
 * compiler check that each adapter really implements its port (L7).
 */
@Module({
  imports: [UnitOfWorkModule, RedisModule],
  providers: [
    PrismaCredentialRepository,
    PrismaSessionRepository,
    RedisSessionCache,
    Argon2idPasswordHasher,
    CryptoSessionTokens,
    { provide: CREDENTIAL_REPOSITORY, inject: [PrismaCredentialRepository], useFactory: (a: PrismaCredentialRepository): CredentialRepository => a },
    { provide: SESSION_REPOSITORY, inject: [PrismaSessionRepository], useFactory: (a: PrismaSessionRepository): SessionRepository => a },
    { provide: SESSION_CACHE, inject: [RedisSessionCache], useFactory: (a: RedisSessionCache): SessionCache => a },
    { provide: PASSWORD_HASHER, inject: [Argon2idPasswordHasher], useFactory: (a: Argon2idPasswordHasher): PasswordHasher => a },
    { provide: SESSION_TOKENS, inject: [CryptoSessionTokens], useFactory: (a: CryptoSessionTokens): SessionTokens => a },
  ],
  exports: [CREDENTIAL_REPOSITORY, SESSION_REPOSITORY, SESSION_CACHE, PASSWORD_HASHER, SESSION_TOKENS],
})
export class AuthPersistenceModule {}
