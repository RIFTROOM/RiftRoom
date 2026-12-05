import { Inject, Injectable } from '@nestjs/common';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../shared/unit-of-work.js';
import { SessionNotAllowedError } from '../domain/session.js';
import { CredentialsService } from './credentials.service.js';
import { LOGIN_BACKOFF, type LoginBackoff } from './ports/login-backoff.port.js';
import { RATE_LIMITER, type RateLimit, type RateLimiter } from './ports/rate-limiter.port.js';
import { USER_DIRECTORY, type UserDirectory } from './ports/user-directory.port.js';
import { RateLimitUnavailableError, RequestRateLimitedError } from './registration-errors.js';
import { SessionsService, type SessionOrigin, type StartedSession } from './sessions.service.js';

const LOGIN_GLOBAL: RateLimit = { bucket: 'login-global', limit: 600, windowSeconds: 60 };
const LOGIN_PEER: RateLimit = { bucket: 'login-peer', limit: 30, windowSeconds: 60 };
const LOGIN_EMAIL: RateLimit = { bucket: 'login-email', limit: 12, windowSeconds: 300 };

export interface LoginResult {
  readonly session: StartedSession;
  readonly emailVerified: boolean;
}

@Injectable()
export class LoginService {
  constructor(
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(CredentialsService) private readonly credentials: CredentialsService,
    @Inject(SessionsService) private readonly sessions: SessionsService,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
    @Inject(LOGIN_BACKOFF) private readonly backoff: LoginBackoff,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
  ) {}

  async login(email: string, password: string, peer: string, origin: SessionOrigin): Promise<LoginResult | null> {
    await this.enforce(LOGIN_GLOBAL, 'all');
    await this.enforce(LOGIN_PEER, peer);
    const canonical = this.users.canonicalEmail(email);
    const subject = canonical ?? email.trim().toLowerCase().normalize('NFC');
    await this.enforce(LOGIN_EMAIL, subject);
    const pair = JSON.stringify([subject, peer]);
    const cooldown = await this.redis(() => this.backoff.remaining(pair));
    if (cooldown > 0) throw new RequestRateLimitedError(cooldown);

    const account = canonical === null ? null : await this.users.findByEmail(canonical);
    const checked = await this.credentials.checkPassword(account?.id ?? null, password);
    if (account === null || account.standing !== 'active' || checked === null) {
      await this.redis(() => this.backoff.failed(pair));
      return null;
    }
    try {
      // Stage 6.5: the password was checked before this point, without a lock. A reset may have replaced it since —
      // then the check is stale and must not become a session. Under the credential row lock (then the session row:
      // the order a reset uses too), a reset either already committed (the version differs: refused) or waits until
      // this session exists (and then revokes it).
      const session = await this.unitOfWork.run(async () => {
        if (!(await this.credentials.isStillCurrent(account.id, checked))) return null;
        return this.sessions.start(account.id, origin);
      });
      if (session === null) {
        await this.redis(() => this.backoff.failed(pair));
        return null;
      }
      return { session, emailVerified: account.emailVerified };
    } catch (error) {
      if (!(error instanceof SessionNotAllowedError)) throw error;
      await this.redis(() => this.backoff.failed(pair));
      return null;
    }
  }

  /** Invalid or absent cookies are already signed out; valid ones must be revoked before reporting success. */
  async logout(token: string | null): Promise<void> {
    if (token !== null) await this.sessions.revokeToken(token);
  }

  private async enforce(limit: RateLimit, subject: string): Promise<void> {
    const decision = await this.redis(() => this.limiter.hit(limit, subject));
    if (!decision.allowed) throw new RequestRateLimitedError(decision.retryAfterSeconds);
  }

  private async redis<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch {
      throw new RateLimitUnavailableError();
    }
  }
}
