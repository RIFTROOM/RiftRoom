import { createHash, randomUUIDv7 } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { EMAIL_TOKEN_TTL_MS, PASSWORD_RESET_TOKEN_TTL_MS, type EmailTokenPurpose } from '../domain/email-token.js';
import type { EmailTokenRepository, NewEmailToken } from '../application/ports/email-token-repository.port.js';

const hashOf = (seed: string) => createHash('sha256').update(seed).digest('hex');
const MINUTE = 60_000;

function token(userId: string, purpose: EmailTokenPurpose = 'verify_email'): NewEmailToken {
  return { id: randomUUIDv7(), userId, purpose, tokenHash: hashOf(randomUUIDv7()) };
}

/**
 * The contract of the EmailTokenRepository port (L7): the in-memory adapter in the unit tests,
 * PrismaEmailTokenRepository against a real PostgreSQL in the container tests. `existingUser` makes an account the
 * tokens may refer to (a real row behind the foreign key; any id in memory). `inUnitOfWork` runs a call the way
 * RegistrationService does (inside `UnitOfWork.run`; as it is in memory). Times come from the store's own clock, so
 * time cannot be set: `age(userId, ms)` makes that user's stored tokens `ms` older instead (negative: newer — rows
 * written by a clock running ahead).
 */
export function describeEmailTokenRepositoryContract(
  adapter: string,
  repository: () => EmailTokenRepository,
  existingUser: () => Promise<string>,
  age: (userId: string, ms: number) => Promise<void>,
  inUnitOfWork: <T>(work: () => Promise<T>) => Promise<T> = (work) => work(),
): void {
  const issue = (t: NewEmailToken) => inUnitOfWork(() => repository().issue(t));
  const consume = (hash: string) => inUnitOfWork(() => repository().consume(hash, 'verify_email'));

  describe(`EmailTokenRepository contract — ${adapter}`, () => {
    it('issues at the store time, valid for 24 hours; the lock can be taken first in the same unit of work', async () => {
      const userId = await existingUser();
      const t = token(userId);
      const issued = await inUnitOfWork(async () => {
        await repository().lock(userId, 'verify_email');
        return repository().issue(t);
      });
      expect(issued.expiresAt.getTime() - issued.createdAt.getTime()).toBe(EMAIL_TOKEN_TTL_MS);
    });

    it('consumes a live token once, not before its issue; afterwards it is already used, and stays so', async () => {
      const userId = await existingUser();
      const t = token(userId);
      const issued = await issue(t);

      const first = await consume(t.tokenHash);
      expect(first).toEqual({ kind: 'consumed', userId, at: expect.any(Date) });
      expect(first.kind === 'consumed' && first.at.getTime()).toBeGreaterThanOrEqual(issued.createdAt.getTime());
      expect(await consume(t.tokenHash)).toEqual({ kind: 'already-used', userId });
      // Even after its expiry, a used token is reported as used (the request was already fulfilled).
      await age(userId, EMAIL_TOKEN_TTL_MS + MINUTE);
      expect(await consume(t.tokenHash)).toEqual({ kind: 'already-used', userId });
    });

    it('a token works for 24 hours after issue, not longer', async () => {
      const [early, late] = [await existingUser(), await existingUser()];
      const [fresh, stale] = [token(early), token(late)];
      await issue(fresh);
      await issue(stale);
      await age(early, EMAIL_TOKEN_TTL_MS - MINUTE);
      await age(late, EMAIL_TOKEN_TTL_MS);

      expect(await consume(stale.tokenHash)).toEqual({ kind: 'invalid' });
      expect(await consume(fresh.tokenHash)).toMatchObject({ kind: 'consumed', userId: early });
    });

    it('a newer token supersedes the older ones of the same user, and is never older; other users keep theirs', async () => {
      const [userId, other] = [await existingUser(), await existingUser()];
      const [first, theirs, second] = [token(userId), token(other), token(userId)];
      const firstIssued = await issue(first);
      await issue(theirs);
      const secondIssued = await issue(second);

      expect(secondIssued.createdAt.getTime()).toBeGreaterThanOrEqual(firstIssued.createdAt.getTime());
      expect(await consume(first.tokenHash)).toEqual({ kind: 'invalid' });
      expect(await consume(second.tokenHash)).toMatchObject({ kind: 'consumed', userId });
      expect(await consume(theirs.tokenHash)).toMatchObject({ kind: 'consumed', userId: other });
    });

    it('a token written by a clock running ahead: the next issue and the consumption are not earlier than it', async () => {
      const userId = await existingUser();
      const ahead = await issue(token(userId));
      await age(userId, -5 * MINUTE);
      const aheadAt = ahead.createdAt.getTime() + 5 * MINUTE;

      const next = token(userId);
      const issued = await issue(next);
      expect(issued.createdAt.getTime()).toBeGreaterThanOrEqual(aheadAt);
      const used = await consume(next.tokenHash);
      expect(used).toMatchObject({ kind: 'consumed', userId });
      expect(used.kind === 'consumed' && used.at.getTime()).toBeGreaterThanOrEqual(issued.createdAt.getTime());
    });

    it('an unknown or malformed hash is invalid', async () => {
      expect(await consume(hashOf('never issued'))).toEqual({ kind: 'invalid' });
      expect(await consume('not-a-hash')).toEqual({ kind: 'invalid' });
    });

    it('purposes are separate: a link works only for its own purpose and supersedes only links of that purpose', async () => {
      const userId = await existingUser();
      const [verify, reset] = [token(userId), token(userId, 'reset_password')];
      await issue(verify);
      await issue(reset);

      expect(await inUnitOfWork(() => repository().consume(verify.tokenHash, 'reset_password'))).toEqual({ kind: 'invalid' });
      expect(await consume(reset.tokenHash)).toEqual({ kind: 'invalid' });
      expect(await inUnitOfWork(() => repository().consume(reset.tokenHash, 'reset_password'))).toMatchObject({ kind: 'consumed', userId });
      expect(await consume(verify.tokenHash)).toMatchObject({ kind: 'consumed', userId });
    });

    it('a reset link works for 30 minutes after issue, not longer', async () => {
      const [early, late] = [await existingUser(), await existingUser()];
      const [fresh, stale] = [token(early, 'reset_password'), token(late, 'reset_password')];
      const issued = await issue(fresh);
      await issue(stale);
      expect(issued.expiresAt.getTime() - issued.createdAt.getTime()).toBe(PASSWORD_RESET_TOKEN_TTL_MS);
      await age(early, PASSWORD_RESET_TOKEN_TTL_MS - MINUTE);
      await age(late, PASSWORD_RESET_TOKEN_TTL_MS);

      expect(await inUnitOfWork(() => repository().consume(stale.tokenHash, 'reset_password'))).toEqual({ kind: 'invalid' });
      expect(await inUnitOfWork(() => repository().consume(fresh.tokenHash, 'reset_password'))).toMatchObject({ kind: 'consumed', userId: early });
    });

    it('ownerOfLive names the user of a live link of that purpose only — never of a used, superseded or expired one', async () => {
      const [userId, expired] = [await existingUser(), await existingUser()];
      const [first, second, old] = [token(userId, 'reset_password'), token(userId, 'reset_password'), token(expired, 'reset_password')];
      await issue(first);
      await issue(old);
      await age(expired, PASSWORD_RESET_TOKEN_TTL_MS);
      expect(await repository().ownerOfLive(first.tokenHash, 'reset_password')).toBe(userId);
      expect(await repository().ownerOfLive(first.tokenHash, 'verify_email')).toBeNull();
      expect(await repository().ownerOfLive(old.tokenHash, 'reset_password')).toBeNull();

      await issue(second);
      expect(await repository().ownerOfLive(first.tokenHash, 'reset_password')).toBeNull();
      await inUnitOfWork(() => repository().consume(second.tokenHash, 'reset_password'));
      expect(await repository().ownerOfLive(second.tokenHash, 'reset_password')).toBeNull();
      expect(await repository().ownerOfLive(hashOf('never issued'), 'reset_password')).toBeNull();
      expect(await repository().ownerOfLive('not-a-hash', 'reset_password')).toBeNull();
    });
  });
}
