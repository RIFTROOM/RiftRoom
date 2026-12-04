import { Injectable } from '@nestjs/common';
import { hash, parseOptions, verify, type Algorithm, type Options } from '@node-rs/argon2';
import type { Password } from '../../domain/password.js';
import type { PasswordHasher } from '../../application/ports/password-hasher.port.js';

/** `Algorithm.Argon2id` of @node-rs/argon2 — a `const enum` the isolated-modules build cannot read. */
const ARGON2ID = 2 as Algorithm;

/**
 * Argon2id parameters (SECURITY §2): the OWASP Password Storage Cheat Sheet minimum — 19 MiB memory,
 * 2 iterations, 1 lane — with a 32-byte hash and the library's 16-byte random salt. Fixed here, in one place:
 * raising them makes needsRehash() true for older hashes, which are then replaced at the next successful
 * sign-in.
 */
export const ARGON2ID_PARAMETERS = Object.freeze({ memoryCost: 19_456, timeCost: 2, parallelism: 1, outputLen: 32 });

const OPTIONS: Options = { algorithm: ARGON2ID, ...ARGON2ID_PARAMETERS };

/**
 * PasswordHasher over @node-rs/argon2 2.2.2 (TECH_STACK §3): prebuilt N-API binaries shipped as optional
 * dependencies — no install script, no node-gyp. Hashing runs off the event loop (libuv thread pool).
 */
@Injectable()
export class Argon2idPasswordHasher implements PasswordHasher {
  hash(password: Password): Promise<string> {
    return hash(password, OPTIONS);
  }

  async verify(stored: string, password: Password): Promise<boolean> {
    // A malformed or foreign hash is a mismatch, not an error: verification fails closed.
    if (!stored.startsWith('$argon2id$')) return false;
    return verify(stored, password).catch(() => false);
  }

  needsRehash(stored: string): boolean {
    try {
      const options = parseOptions(stored);
      return (
        options.algorithm !== ARGON2ID ||
        options.memoryCost !== ARGON2ID_PARAMETERS.memoryCost ||
        options.timeCost !== ARGON2ID_PARAMETERS.timeCost ||
        options.parallelism !== ARGON2ID_PARAMETERS.parallelism ||
        options.outputLen !== ARGON2ID_PARAMETERS.outputLen
      );
    } catch {
      return true;
    }
  }
}
