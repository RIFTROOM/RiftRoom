import { randomUUIDv7 } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { CredentialsService } from '../application/credentials.service.js';
import type { PasswordHasher } from '../application/ports/password-hasher.port.js';
import { InvalidPasswordError, type Password } from '../domain/password.js';
import { UnknownUserError } from '../domain/session.js';
import { Argon2idPasswordHasher } from '../infrastructure/security/argon2id-password-hasher.js';
import { FakeUserDirectory, InMemoryCredentialRepository } from './fakes.js';

/** The real Argon2id hasher, counting what is asked of it. */
class CountingHasher implements PasswordHasher {
  readonly real = new Argon2idPasswordHasher();
  hashes = 0;
  verifications = 0;
  outdated = new Set<string>();
  /** Runs before a hash is made (a reset that commits while a sign-in rehashes, say). */
  beforeHash: (() => Promise<void>) | undefined;

  async hash(password: Password): Promise<string> {
    this.hashes += 1;
    const before = this.beforeHash;
    this.beforeHash = undefined;
    await before?.();
    return this.real.hash(password);
  }

  verify(hash: string, password: Password): Promise<boolean> {
    this.verifications += 1;
    return this.real.verify(hash, password);
  }

  needsRehash(hash: string): boolean {
    return this.outdated.has(hash) || this.real.needsRehash(hash);
  }
}

const PASSWORD = 'Довгий пароль 2026!';

let credentials: InMemoryCredentialRepository;
let hasher: CountingHasher;
let users: FakeUserDirectory;
let service: CredentialsService;

beforeEach(() => {
  credentials = new InMemoryCredentialRepository();
  hasher = new CountingHasher();
  users = new FakeUserDirectory();
  service = new CredentialsService(credentials, hasher, users);
});

describe('CredentialsService', () => {
  it('stores only an Argon2id hash of the password, and verifies it', async () => {
    const userId = users.add();
    await service.setPassword(userId, PASSWORD);

    const stored = credentials.hashes.get(userId)!;
    expect(stored).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(stored).not.toContain(PASSWORD);
    expect(await service.verifyPassword(userId, PASSWORD)).toBe(true);
    expect(await service.verifyPassword(userId, `${PASSWORD} `)).toBe(false);
    expect(await service.verifyPassword(userId, 'довгий пароль 2026!')).toBe(false);
  });

  it('verifies a password typed with other Unicode code points (NFKC)', async () => {
    const userId = users.add();
    await service.setPassword(userId, 'Мій ключ: йога-2026');
    expect(await service.verifyPassword(userId, 'Мій ключ: и\u0306ога-2026')).toBe(true);
  });

  it('refuses a password that breaks the policy, and a user that does not exist', async () => {
    await expect(service.setPassword(users.add(), 'короткий')).rejects.toBeInstanceOf(InvalidPasswordError);
    await expect(service.setPassword(randomUUIDv7(), PASSWORD)).rejects.toBeInstanceOf(UnknownUserError);
    expect(credentials.hashes.size).toBe(0);
  });

  it('a user without a password still costs one Argon2id verification, and the answer is false', async () => {
    const before = hasher.verifications;
    expect(await service.verifyPassword(users.add(), PASSWORD)).toBe(false);
    expect(await service.verifyPassword(randomUUIDv7(), PASSWORD)).toBe(false);
    expect(await service.verifyPassword(users.add(), 'x')).toBe(false); // breaks the policy: matches nothing
    expect(hasher.verifications - before).toBe(3);
  });

  it('replaces an outdated hash after a successful check — and only then', async () => {
    const userId = users.add();
    await service.setPassword(userId, PASSWORD);
    const old = credentials.hashes.get(userId)!;
    hasher.outdated.add(old);

    expect(await service.verifyPassword(userId, 'wrong password!!')).toBe(false);
    expect(credentials.hashes.get(userId)).toBe(old);

    expect(await service.verifyPassword(userId, PASSWORD)).toBe(true);
    expect(credentials.hashes.get(userId)).not.toBe(old);
    expect(await service.verifyPassword(userId, PASSWORD)).toBe(true);
  });

  it('a rehash never overwrites a password stored meanwhile (Stage 6.5: a reset during a sign-in)', async () => {
    const userId = users.add();
    await service.setPassword(userId, PASSWORD);
    hasher.outdated.add(credentials.hashes.get(userId)!);
    hasher.beforeHash = () => service.setPassword(userId, 'Новий пароль після скидання');

    expect(await service.checkPassword(userId, PASSWORD)).toEqual({ version: 1 });
    expect(credentials.versions.get(userId)).toBe(2);
    expect(await service.verifyPassword(userId, PASSWORD)).toBe(false);
    expect(await service.verifyPassword(userId, 'Новий пароль після скидання')).toBe(true);
  });

  it('a checked password is current only while its version is the stored one', async () => {
    const userId = users.add();
    await service.setPassword(userId, PASSWORD);
    const checked = (await service.checkPassword(userId, PASSWORD))!;
    expect(await service.isStillCurrent(userId, checked)).toBe(true);
    await service.setPassword(userId, 'Новий пароль після скидання');
    expect(await service.isStillCurrent(userId, checked)).toBe(false);
    expect(await service.isStillCurrent(users.add(), checked)).toBe(false);
  });
});
