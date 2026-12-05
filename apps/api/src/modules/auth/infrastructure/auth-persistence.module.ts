import { Module } from '@nestjs/common';
import { UnitOfWorkModule } from '../../../platform/database/unit-of-work.module.js';
import { RedisModule } from '../../../platform/redis/redis.module.js';
import { CREDENTIAL_REPOSITORY, type CredentialRepository } from '../application/ports/credential-repository.port.js';
import { EMAIL_TOKEN_REPOSITORY, type EmailTokenRepository } from '../application/ports/email-token-repository.port.js';
import { EMAIL_TOKENS, type EmailTokens } from '../application/ports/email-tokens.port.js';
import { LOGIN_BACKOFF, type LoginBackoff } from '../application/ports/login-backoff.port.js';
import { PASSWORD_HASHER, type PasswordHasher } from '../application/ports/password-hasher.port.js';
import { RATE_LIMITER, type RateLimiter } from '../application/ports/rate-limiter.port.js';
import { SESSION_CACHE, type SessionCache } from '../application/ports/session-cache.port.js';
import { SESSION_REPOSITORY, type SessionRepository } from '../application/ports/session-repository.port.js';
import { SESSION_TOKENS, type SessionTokens } from '../application/ports/session-tokens.port.js';
import { PrismaCredentialRepository } from './persistence/prisma-credential.repository.js';
import { PrismaEmailTokenRepository } from './persistence/prisma-email-token.repository.js';
import { PrismaSessionRepository } from './persistence/prisma-session.repository.js';
import { RedisLoginBackoff } from './redis/redis-login-backoff.js';
import { RedisRateLimiter } from './redis/redis-rate-limiter.js';
import { RedisSessionCache } from './redis/redis-session-cache.js';
import { Argon2idPasswordHasher } from './security/argon2id-password-hasher.js';
import { BoundedPasswordHasher } from './security/bounded-password-hasher.js';
import { CryptoSessionTokens } from './security/crypto-session-tokens.js';

/**
 * Explicit activation of the database and Redis for `auth` (B5, B7) — here, in the module's infrastructure,
 * never in AppModule — and the binding of every technical port to its adapter. The typed factories make the
 * compiler check that each adapter really implements its port (L7).
 *
 * Re-exports UnitOfWorkModule, so the module's composition roots get the UnitOfWork port without importing
 * platform/database themselves (B5).
 */
@Module({
  imports: [UnitOfWorkModule, RedisModule],
  providers: [
    PrismaCredentialRepository,
    PrismaSessionRepository,
    PrismaEmailTokenRepository,
    RedisSessionCache,
    RedisRateLimiter,
    RedisLoginBackoff,
    Argon2idPasswordHasher,
    CryptoSessionTokens,
    { provide: CREDENTIAL_REPOSITORY, inject: [PrismaCredentialRepository], useFactory: (a: PrismaCredentialRepository): CredentialRepository => a },
    { provide: SESSION_REPOSITORY, inject: [PrismaSessionRepository], useFactory: (a: PrismaSessionRepository): SessionRepository => a },
    { provide: SESSION_CACHE, inject: [RedisSessionCache], useFactory: (a: RedisSessionCache): SessionCache => a },
    { provide: EMAIL_TOKEN_REPOSITORY, inject: [PrismaEmailTokenRepository], useFactory: (a: PrismaEmailTokenRepository): EmailTokenRepository => a },
    { provide: RATE_LIMITER, inject: [RedisRateLimiter], useFactory: (a: RedisRateLimiter): RateLimiter => a },
    { provide: LOGIN_BACKOFF, inject: [RedisLoginBackoff], useFactory: (a: RedisLoginBackoff): LoginBackoff => a },
    // One bound for the whole process: every Argon2id hash and verification goes through it (SECURITY §6).
    { provide: PASSWORD_HASHER, inject: [Argon2idPasswordHasher], useFactory: (a: Argon2idPasswordHasher): PasswordHasher => new BoundedPasswordHasher(a) },
    { provide: SESSION_TOKENS, inject: [CryptoSessionTokens], useFactory: (a: CryptoSessionTokens): SessionTokens => a },
    { provide: EMAIL_TOKENS, inject: [CryptoSessionTokens], useFactory: (a: CryptoSessionTokens): EmailTokens => a },
  ],
  exports: [
    CREDENTIAL_REPOSITORY,
    SESSION_REPOSITORY,
    SESSION_CACHE,
    PASSWORD_HASHER,
    SESSION_TOKENS,
    EMAIL_TOKEN_REPOSITORY,
    EMAIL_TOKENS,
    RATE_LIMITER,
    LOGIN_BACKOFF,
    UnitOfWorkModule,
  ],
})
export class AuthPersistenceModule {}
