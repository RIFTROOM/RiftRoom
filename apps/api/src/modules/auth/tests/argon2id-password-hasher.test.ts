import { arch, platform } from 'node:process';
import { describe, expect, it } from 'vitest';
import type { Password } from '../domain/password.js';
import { ARGON2ID_PARAMETERS, Argon2idPasswordHasher } from '../infrastructure/security/argon2id-password-hasher.js';

const hasher = new Argon2idPasswordHasher();
const password = 'Пароль для перевірки 🔑' as Password;

// Real hashing with the native binary of this machine: macOS arm64 locally, Linux x64 (glibc) in CI.
describe(`Argon2idPasswordHasher — @node-rs/argon2 on ${platform}-${arch}`, () => {
  it('hashes with Argon2id and the configured OWASP parameters, a fresh salt each time', async () => {
    const [a, b] = [await hasher.hash(password), await hasher.hash(password)];
    const { memoryCost, timeCost, parallelism } = ARGON2ID_PARAMETERS;
    expect(a).toMatch(new RegExp(`^\\$argon2id\\$v=19\\$m=${memoryCost},t=${timeCost},p=${parallelism}\\$[A-Za-z0-9+/]{22}\\$[A-Za-z0-9+/]{43}$`));
    expect(a).not.toBe(b);
    expect(a).not.toContain(password);
  });

  it('verifies the right password and refuses a wrong one', async () => {
    const stored = await hasher.hash(password);
    expect(await hasher.verify(stored, password)).toBe(true);
    expect(await hasher.verify(stored, 'Пароль для перевірки 🔒' as Password)).toBe(false);
  });

  it('fails closed on a malformed or foreign hash: false, never an exception', async () => {
    expect(await hasher.verify('', password)).toBe(false);
    expect(await hasher.verify('$argon2id$v=19$m=19456,t=2,p=1$broken', password)).toBe(false);
    expect(await hasher.verify('$2b$10$abcdefghijklmnopqrstuuJ9kq2b6PZZ0hHn5nI5jE2cH0e9bYw2', password)).toBe(false);
  });

  it('asks for a rehash when the parameters differ from the configured ones', async () => {
    expect(hasher.needsRehash(await hasher.hash(password))).toBe(false);
    const weaker = '$argon2id$v=19$m=4096,t=1,p=1$c2FsdHNhbHRzYWx0c2FsdA$9bTL4Pt2JY4ADbb2y2yYJmJXhcl9H4Q3ZbOE5qN6pWs';
    expect(hasher.needsRehash(weaker)).toBe(true);
    expect(hasher.needsRehash('garbage')).toBe(true);
  });
});
