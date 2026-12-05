import { createHash, randomUUIDv7 } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { EMAIL_TOKEN_TTL_MS, emailTokenExpiry } from '../domain/email-token.js';
import type { EmailTokenRepository, NewEmailToken } from '../application/ports/email-token-repository.port.js';

const hashOf = (seed: string) => createHash('sha256').update(seed).digest('hex');
const at = (iso: string) => new Date(iso);
const T0 = at('2026-12-04T10:00:00.000Z');

function token(userId: string, createdAt = T0): NewEmailToken {
  return { id: randomUUIDv7(), userId, purpose: 'verify_email', tokenHash: hashOf(randomUUIDv7()), createdAt, expiresAt: emailTokenExpiry(createdAt) };
}

/**
 * The contract of the EmailTokenRepository port (L7): the in-memory adapter in the unit tests,
 * PrismaEmailTokenRepository against a real PostgreSQL in the container tests. `existingUser` makes an account the
 * tokens may refer to (a real row behind the foreign key; any id in memory). `inUnitOfWork` runs a call the way
 * RegistrationService does (inside `UnitOfWork.run`; as it is in memory).
 */
export function describeEmailTokenRepositoryContract(
  adapter: string,
  repository: () => EmailTokenRepository,
  existingUser: () => Promise<string>,
  inUnitOfWork: <T>(work: () => Promise<T>) => Promise<T> = (work) => work(),
): void {
  const issue = (t: NewEmailToken) => inUnitOfWork(() => repository().issue(t));
  const consume = (hash: string, now: Date) => inUnitOfWork(() => repository().consume(hash, 'verify_email', now));

  describe(`EmailTokenRepository contract — ${adapter}`, () => {

    it('consumes a live token once; afterwards it is already used, and stays so', async () => {
      const userId = await existingUser();
      const t = token(userId);
      await issue(t);

      expect(await consume(t.tokenHash, at('2026-12-04T11:00:00.000Z'))).toEqual({ kind: 'consumed', userId });
      expect(await consume(t.tokenHash, at('2026-12-04T11:00:01.000Z'))).toEqual({ kind: 'already-used', userId });
      // Even after its expiry, a used token is reported as used (the request was already fulfilled).
      expect(await consume(t.tokenHash, at('2026-12-06T11:00:00.000Z'))).toEqual({ kind: 'already-used', userId });
    });

    it('a token works until 24 hours after issue, not a millisecond longer', async () => {
      const userId = await existingUser();
      const [early, late] = [token(userId), token(await existingUser())];
      await issue(early);
      await issue(late);

      expect(await consume(late.tokenHash, new Date(T0.getTime() + EMAIL_TOKEN_TTL_MS))).toEqual({ kind: 'invalid' });
      expect(await consume(early.tokenHash, new Date(T0.getTime() + EMAIL_TOKEN_TTL_MS - 1))).toEqual({ kind: 'consumed', userId });
    });

    it('a newer token supersedes the older ones of the same user; other users keep theirs', async () => {
      const [userId, other] = [await existingUser(), await existingUser()];
      const first = token(userId);
      const theirs = token(other);
      await issue(first);
      await issue(theirs);
      const second = token(userId, at('2026-12-04T10:05:00.000Z'));
      await issue(second);

      const now = at('2026-12-04T10:10:00.000Z');
      expect(await consume(first.tokenHash, now)).toEqual({ kind: 'invalid' });
      expect(await consume(second.tokenHash, now)).toEqual({ kind: 'consumed', userId });
      expect(await consume(theirs.tokenHash, now)).toEqual({ kind: 'consumed', userId: other });
    });

    it('an unknown or malformed hash is invalid', async () => {
      expect(await consume(hashOf('never issued'), T0)).toEqual({ kind: 'invalid' });
      expect(await consume('not-a-hash', T0)).toEqual({ kind: 'invalid' });
    });
  });
}
