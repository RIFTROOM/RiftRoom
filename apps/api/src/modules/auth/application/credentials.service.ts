import { Inject, Injectable } from '@nestjs/common';
import { InvalidPasswordError, normalizePassword, type Password } from '../domain/password.js';
import { UnknownUserError } from '../domain/session.js';
import { CREDENTIAL_REPOSITORY, type CredentialRepository } from './ports/credential-repository.port.js';
import { PASSWORD_HASHER, type PasswordHasher } from './ports/password-hasher.port.js';
import { USER_DIRECTORY, type UserDirectory } from './ports/user-directory.port.js';

/** Hashed once per process, never stored: the stand-in a missing credential is verified against. */
const TIMING_STAND_IN = 'riftroom timing stand-in, matches no account' as Password;
/** Runs a normally shaped lookup for an unknown account too; never use any hash returned for this placeholder. */
const MISSING_USER_LOOKUP = '00000000-0000-7000-8000-000000000000';

/** A password that matched: the version of the stored password it was checked against. */
export interface CheckedPassword {
  readonly version: number;
}

/**
 * Credentials (SECURITY §2): Argon2id hashes of passwords. Used by sign-in (Stage 6.4) and, through its repository,
 * by registration and password reset (Stage 6.3, 6.5).
 */
@Injectable()
export class CredentialsService {
  private standIn: Promise<string> | undefined;

  constructor(
    @Inject(CREDENTIAL_REPOSITORY) private readonly credentials: CredentialRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(USER_DIRECTORY) private readonly users: UserDirectory,
  ) {}

  /**
   * Sets (or replaces) the user's password. Throws InvalidPasswordError when it breaks the policy and
   * UnknownUserError when there is no such user. Ending other sessions after a change is the caller's step
   * (AUTH-5: SessionsService.revokeUserSessions).
   */
  async setPassword(userId: string, password: string): Promise<void> {
    const normalized = normalizePassword(password);
    if ((await this.users.standingOf(userId)) === 'unknown') throw new UnknownUserError();
    await this.credentials.save(userId, await this.hasher.hash(normalized));
  }

  /**
   * Whether `password` is the user's password. Never throws for a wrong, malformed or missing credential — the
   * answer is false. A user without a credential costs one Argon2id verification as well (against a stand-in
   * hash), so the time taken does not tell whether the account has a password (SECURITY §2). A hash made with
   * older parameters is replaced after a successful check.
   */
  async verifyPassword(userId: string | null, password: string): Promise<boolean> {
    return (await this.checkPassword(userId, password)) !== null;
  }

  /**
   * As `verifyPassword`, but tells which password version matched (null: no match). The rehash of a hash made with
   * older parameters is conditional: if a new password was stored meanwhile (a reset), it is left alone.
   */
  async checkPassword(userId: string | null, password: string): Promise<CheckedPassword | null> {
    const lookup = await this.credentials.find(userId ?? MISSING_USER_LOOKUP);
    const stored = userId === null ? null : lookup;
    // All paths share cold-start work; subsequent attempts each verify one hash.
    const dummyHash = await this.standInHash();
    const candidate = policyConforming(password);
    if (stored === null || candidate === null) {
      await this.hasher.verify(dummyHash, candidate ?? TIMING_STAND_IN);
      return null;
    }
    if (!(await this.hasher.verify(stored.passwordHash, candidate))) return null;
    if (userId !== null && this.hasher.needsRehash(stored.passwordHash)) {
      await this.credentials.rehash(userId, stored.passwordHash, await this.hasher.hash(candidate));
    }
    return { version: stored.version };
  }

  /**
   * Inside a unit of work: whether the user's password is still the checked version — with the credential row
   * locked against a change until the unit of work ends (a reset waits; or this waits for a reset and sees it).
   */
  async isStillCurrent(userId: string, checked: CheckedPassword): Promise<boolean> {
    return (await this.credentials.lockVersion(userId)) === checked.version;
  }

  private standInHash(): Promise<string> {
    this.standIn ??= this.hasher.hash(TIMING_STAND_IN).catch((error: unknown) => {
      // A full Argon2id queue is temporary; a failed first calculation must not poison later logins.
      this.standIn = undefined;
      throw error;
    });
    return this.standIn;
  }
}

/** The normalised password, or null when it breaks the policy — such a password matches nothing. */
function policyConforming(password: string): Password | null {
  try {
    return normalizePassword(password);
  } catch (error) {
    if (error instanceof InvalidPasswordError) return null;
    throw error;
  }
}
