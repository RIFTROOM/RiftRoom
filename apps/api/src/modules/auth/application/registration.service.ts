import { Inject, Injectable } from '@nestjs/common';
import { ID_GENERATOR, type IdGenerator } from '../../../shared/id-generator.js';
import { UNIT_OF_WORK, type UnitOfWork } from '../../../shared/unit-of-work.js';
import { isTooCommonPassword, PasswordTooCommonError } from '../domain/chosen-password.js';
import { InvalidEmailTokenError } from '../domain/email-token.js';
import { normalizePassword } from '../domain/password.js';
import { CREDENTIAL_REPOSITORY, type CredentialRepository } from './ports/credential-repository.port.js';
import { EMAIL_TOKEN_REPOSITORY, type EmailTokenRepository, type EmailTokenUse } from './ports/email-token-repository.port.js';
import { EMAIL_TOKENS, type EmailTokens } from './ports/email-tokens.port.js';
import { PASSWORD_HASHER, type PasswordHasher } from './ports/password-hasher.port.js';
import { RATE_LIMITER, type RateLimit, type RateLimiter } from './ports/rate-limiter.port.js';
import {
  AccountEmailTakenError,
  AccountFieldInvalidError,
  AccountHandleTakenError,
  USER_DIRECTORY,
  type AccountSummary,
  type UserDirectory,
} from './ports/user-directory.port.js';
import { VERIFICATION_MAILER, type VerificationMailer } from './ports/verification-mailer.port.js';
import { RateLimitUnavailableError, RequestRateLimitedError } from './registration-errors.js';
import { REGISTER_PER_EMAIL, REGISTER_PER_IP, RESEND_PER_EMAIL, RESEND_PER_IP, VERIFY_PER_IP } from './registration-limits.js';

export interface Registration {
  readonly email: string;
  readonly handle: string;
  /** Optional: the handle as typed when absent. */
  readonly displayName?: string | undefined;
  readonly password: string;
}

/**
 * Registration and e-mail verification (Stage 6.3: AUTH-1, AUTH-2). Application layer: ports only.
 *
 * Neutrality (AUTH-1): `register` and `resendVerification` resolve the same way whether or not the address has an
 * account — a taken address, a race for it, a repeated request, a mail server that is down all end as an accepted
 * request. Only the mailbox learns the outcome. What may differ is decided by the input alone: an invalid field, a
 * too common password, a taken handle (handles are public), a used-up limit.
 *
 * No session is created here: signing in is Stage 6.4.
 *
 * Transactions: account, password and link are created in one unit of work; a resend and a verification of one
 * account are serialised by the repository's per-user lock (lock order and the one clock: EmailTokenRepository).
 * Mail is handed over only after the commit, and only when a link was really issued.
 */
@Injectable()
export class RegistrationService {
  constructor(
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
    @Inject(EMAIL_TOKEN_REPOSITORY) private readonly emailTokens: EmailTokenRepository,
    @Inject(EMAIL_TOKENS) private readonly tokens: EmailTokens,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(RATE_LIMITER) private readonly limiter: RateLimiter,
    @Inject(VERIFICATION_MAILER) private readonly mailer: VerificationMailer,
    @Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
  ) {}

  /**
   * AUTH-1. Throws, before anything is stored: RequestRateLimitedError / RateLimitUnavailableError,
   * AccountFieldInvalidError, InvalidPasswordError, PasswordTooCommonError, AccountHandleTakenError,
   * PasswordHasherBusyError. Otherwise resolves — for a new address with the account, its password and a
   * verification link created in one transaction and the mail handed over after the commit; for a taken address
   * with nothing stored and nothing sent.
   */
  async register(registration: Registration, clientAddress: string): Promise<void> {
    await this.enforce(REGISTER_PER_IP, clientAddress);
    const account = this.users.normalizeNewAccount({
      email: registration.email,
      handle: registration.handle,
      displayName: registration.displayName ?? registration.handle,
    });
    const password = normalizePassword(registration.password);
    if (isTooCommonPassword(password, [account.email, account.handle, account.displayName])) throw new PasswordTooCommonError();
    await this.enforce(REGISTER_PER_EMAIL, account.email);
    // Handles are public: a taken one may be named, whatever the e-mail address is.
    if (!(await this.users.isHandleAvailable(account.handle))) throw new AccountHandleTakenError();

    // Hashed before the transaction (and for a taken address too): Argon2id never runs with a connection held, and
    // a taken address costs the same time as a new one.
    const passwordHash = await this.hasher.hash(password);
    const { token, hash: tokenHash } = this.tokens.issue();
    try {
      await this.unitOfWork.run(async () => {
        const userId = await this.users.createAccount(account);
        await this.credentials.save(userId, passwordHash);
        await this.issueVerification(userId, tokenHash);
      });
    } catch (error) {
      // The address has an account (possibly since a concurrent request): the same answer, nothing sent.
      if (error instanceof AccountEmailTakenError) return;
      throw error;
    }
    this.mailer.send({ to: account.email, token });
  }

  /**
   * AUTH-2: a new verification link for an active, unverified account — the older links stop working. Resolves the
   * same for an unknown, verified or suspended account (nothing is sent then). Throws RequestRateLimitedError /
   * RateLimitUnavailableError and AccountFieldInvalidError (`email`) for what is not an e-mail address.
   *
   * The first look-up only spares the transaction for the common cases. Eligibility is decided again inside the unit
   * of work, after the account's token lock: a verification (or a suspension) that committed while this request
   * waited is seen, and then no link is issued and no mail is sent.
   */
  async resendVerification(email: string, clientAddress: string): Promise<void> {
    await this.enforce(RESEND_PER_IP, clientAddress);
    const canonical = this.users.canonicalEmail(email);
    if (canonical === null) throw new AccountFieldInvalidError('email');
    await this.enforce(RESEND_PER_EMAIL, canonical);

    const account = await this.users.findByEmail(canonical);
    if (!awaitsVerification(account)) return;
    const { token, hash: tokenHash } = this.tokens.issue();
    const issued = await this.unitOfWork.run(async () => {
      await this.emailTokens.lock(account.id, 'verify_email');
      if (!awaitsVerification(await this.users.findById(account.id))) return false;
      await this.issueVerification(account.id, tokenHash);
      return true;
    });
    if (issued) this.mailer.send({ to: canonical, token });
  }

  /**
   * AUTH-2: consumes the link token and marks the address verified, in one transaction. Idempotent: a token that
   * was already used resolves again without changing anything. Throws InvalidEmailTokenError for an unknown,
   * expired, superseded or malformed token, and RequestRateLimitedError / RateLimitUnavailableError.
   */
  async verifyEmail(token: string, clientAddress: string): Promise<void> {
    await this.enforce(VERIFY_PER_IP, clientAddress);
    const tokenHash = this.tokens.hashOf(token);
    if (tokenHash === null) throw new InvalidEmailTokenError();
    const use = await this.unitOfWork.run(async (): Promise<EmailTokenUse> => {
      // Lock order: the account's token lock (taken by consume), the token row, then the account row.
      const found = await this.emailTokens.consume(tokenHash, 'verify_email');
      if (found.kind === 'consumed') await this.users.markEmailVerified(found.userId, found.at);
      return found;
    });
    if (use.kind === 'invalid') throw new InvalidEmailTokenError();
  }

  private async issueVerification(userId: string, tokenHash: string): Promise<void> {
    await this.emailTokens.issue({ id: this.ids.next(), userId, purpose: 'verify_email', tokenHash });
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

/** An active account whose address is not verified yet — the only kind a verification link is sent to. */
function awaitsVerification(account: AccountSummary | null): account is AccountSummary {
  return account !== null && account.standing === 'active' && !account.emailVerified;
}
