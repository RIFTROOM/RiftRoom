import { Inject, Injectable } from '@nestjs/common';
import { ID_GENERATOR, type IdGenerator } from '../../../shared/id-generator.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../shared/unit-of-work.js';
import { isTooCommonPassword, PasswordTooCommonError } from '../domain/chosen-password.js';
import { normalizePassword } from '../domain/password.js';
import { CREDENTIAL_REPOSITORY, type CredentialRepository } from './ports/credential-repository.port.js';
import { EMAIL_TOKEN_REPOSITORY, type EmailTokenRepository } from './ports/email-token-repository.port.js';
import { EMAIL_TOKENS, type EmailTokens } from './ports/email-tokens.port.js';
import { PASSWORD_HASHER, type PasswordHasher } from './ports/password-hasher.port.js';
import { PASSWORD_RESET_MAILER, type PasswordResetMailer } from './ports/password-reset-mailer.port.js';
import { RATE_LIMITER, type RateLimit, type RateLimiter } from './ports/rate-limiter.port.js';
import { AccountFieldInvalidError, USER_DIRECTORY, type AccountSummary, type UserDirectory } from './ports/user-directory.port.js';
import { InvalidResetTokenError, PasswordResetUnavailableError } from './password-reset-errors.js';
import { FORGOT_PASSWORD_PER_EMAIL, FORGOT_PASSWORD_PER_IP, RESET_PASSWORD_PER_IP } from './password-reset-limits.js';
import { RateLimitUnavailableError, RequestRateLimitedError } from './registration-errors.js';
import { SessionsService } from './sessions.service.js';

/** Thrown inside the unit of work to roll it back when the link's account may no longer sign in. */
class IneligibleAccountError extends Error {
  constructor() {
    super('The account may not reset its password');
    this.name = 'IneligibleAccountError';
  }
}

/**
 * Password reset (Stage 6.5, AUTH-5), docs/implementation/AUTH_PASSWORD_RESET.md. Application layer: ports only.
 *
 * - `requestReset` is neutral: it resolves the same for an unknown, suspended or active account; only an active one
 *   gets a link (purpose `reset_password`, 30 minutes, hash only, a newer link supersedes the older ones). The mail is
 *   handed over after the commit.
 * - `resetPassword` consumes the link, stores the new password (Argon2id, the registration policy) and ends **every**
 *   session of the account in one unit of work; it signs nobody in. Any store failure rolls all of it back — the link
 *   still works, the old password and sessions are unchanged — and is reported as PasswordResetUnavailableError,
 *   never as a success. The password-changed notice is handed over only after the commit.
 *
 * Lock order (shared with Stage 6.3 and sign-in): the account's token lock (per user and purpose) → the token row →
 * the credential row → the session rows → the account row. Sign-in takes the credential row (FOR SHARE) before it
 * inserts a session, so a sign-in whose password check went stale during a reset cannot create a session, and a
 * session created before the reset took the credential row is ended by it (LoginService, CredentialsService).
 */
@Injectable()
export class PasswordResetService {
  constructor(
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
    @Inject(EMAIL_TOKEN_REPOSITORY) private readonly emailTokens: EmailTokenRepository,
    @Inject(EMAIL_TOKENS) private readonly tokens: EmailTokens,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
    @Inject(PASSWORD_RESET_MAILER) private readonly mailer: PasswordResetMailer,
    @Inject(SessionsService) private readonly sessions: SessionsService,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
  ) {}

  /**
   * AUTH-5, step 1. Throws RequestRateLimitedError / RateLimitUnavailableError and AccountFieldInvalidError
   * (`email`) for what is not an e-mail address; otherwise resolves the same whatever account the address has.
   * Eligibility is decided again inside the unit of work, after the account's reset-token lock.
   */
  async requestReset(email: string, clientAddress: string): Promise<void> {
    await this.enforce(FORGOT_PASSWORD_PER_IP, clientAddress);
    const canonical = this.users.canonicalEmail(email);
    if (canonical === null) throw new AccountFieldInvalidError('email');
    await this.enforce(FORGOT_PASSWORD_PER_EMAIL, canonical);

    const account = await this.users.findByEmail(canonical);
    if (!mayReset(account)) return;
    const { token, hash: tokenHash } = this.tokens.issue();
    const recipient = await this.unavailableOnFailure(() =>
      this.unitOfWork.run(async (): Promise<string | null> => {
        await this.emailTokens.lock(account.id, 'reset_password');
        const current = await this.users.findById(account.id);
        if (!mayReset(current)) return null;
        await this.emailTokens.issue({ id: this.ids.next(), userId: account.id, purpose: 'reset_password', tokenHash });
        return current.email;
      }),
    );
    if (recipient !== null) this.mailer.sendResetLink({ to: recipient, token });
  }

  /**
   * AUTH-5, step 2. Throws, with nothing changed: RequestRateLimitedError / RateLimitUnavailableError,
   * InvalidResetTokenError (unknown, used, superseded, expired, malformed, or the account is not active),
   * InvalidPasswordError, PasswordTooCommonError, PasswordHasherBusyError, PasswordResetUnavailableError.
   */
  async resetPassword(token: string, password: string, clientAddress: string): Promise<void> {
    await this.enforce(RESET_PASSWORD_PER_IP, clientAddress);
    const tokenHash = this.tokens.hashOf(token);
    if (tokenHash === null) throw new InvalidResetTokenError();
    const newPassword = normalizePassword(password);
    // A look without a lock, so a dead link costs no Argon2id and the policy can see the account's address; the
    // consumption below decides.
    const ownerId = await this.unavailableOnFailure(() => this.emailTokens.ownerOfLive(tokenHash, 'reset_password'));
    const owner = ownerId === null ? null : await this.unavailableOnFailure(() => this.users.findById(ownerId));
    if (!mayReset(owner)) throw new InvalidResetTokenError();
    if (isTooCommonPassword(newPassword, [owner.email])) throw new PasswordTooCommonError();
    // Hashed before the transaction: Argon2id never runs with a connection or a lock held.
    const passwordHash = await this.hasher.hash(newPassword);

    const recipient = await this.unavailableOnFailure(() =>
      this.unitOfWork.run(async (): Promise<string | null> => {
        const use = await this.emailTokens.consume(tokenHash, 'reset_password');
        if (use.kind !== 'consumed') return null;
        const account = await this.users.findById(use.userId);
        // Suspended (or gone) since the look above: roll back, so nothing — not even the consumption — is kept.
        if (!mayReset(account)) throw new IneligibleAccountError();
        await this.credentials.save(use.userId, passwordHash);
        // Every session, not only "the others": an unauthenticated reset has no current session to keep. The Redis
        // marks go first; if they fail, this throws and the whole unit of work rolls back.
        await this.sessions.revokeUserSessions(use.userId);
        return account.email;
      }),
    );
    if (recipient === null) throw new InvalidResetTokenError();
    this.mailer.sendPasswordChanged({ to: recipient });
  }

  /** Runs a step against the stores; a failure becomes PasswordResetUnavailableError (nothing was kept). */
  private async unavailableOnFailure<T>(step: () => Promise<T>): Promise<T> {
    try {
      return await step();
    } catch (error) {
      if (error instanceof IneligibleAccountError) throw new InvalidResetTokenError();
      throw new PasswordResetUnavailableError();
    }
  }

  private async enforce(limit: RateLimit, subject: string): Promise<void> {
    let decision;
    try {
      decision = await this.limiter.hit(limit, subject);
    } catch {
      // Fail closed: without the store, no limit can be enforced — the request is refused, not let through.
      throw new RateLimitUnavailableError();
    }
    if (!decision.allowed) throw new RequestRateLimitedError(decision.retryAfterSeconds);
  }
}

/** Only an active account may get a reset link or reset its password (unverified ones too: the mail proves it). */
function mayReset(account: AccountSummary | null): account is AccountSummary {
  return account !== null && account.standing === 'active';
}
