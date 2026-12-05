import { PasswordHasherBusyError, type PasswordHasher } from '../../application/ports/password-hasher.port.js';
import type { Password } from '../../domain/password.js';

export interface HashingBounds {
  /** Hashes running at once. @node-rs/argon2 runs them on libuv's thread pool (4 threads by default). */
  readonly concurrent: number;
  /** Hashes allowed to wait for a free slot; one more is refused with PasswordHasherBusyError. */
  readonly queued: number;
}

/** Argon2id with m = 19 MiB: 4 at once is at most ~76 MiB; 64 waiting keep a burst short and bounded. */
export const DEFAULT_HASHING_BOUNDS: HashingBounds = { concurrent: 4, queued: 64 };

/**
 * A PasswordHasher that bounds how many Argon2id computations run and wait at once (SECURITY §6, bounded work): a
 * flood of registrations or sign-ins cannot pile up memory and CPU without limit — beyond the bound a request is
 * refused at once (503) instead of queueing. `needsRehash` is cheap and passes straight through.
 */
export class BoundedPasswordHasher implements PasswordHasher {
  private running = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(
    private readonly inner: PasswordHasher,
    private readonly bounds: HashingBounds = DEFAULT_HASHING_BOUNDS,
  ) {}

  hash(password: Password): Promise<string> {
    return this.bounded(() => this.inner.hash(password));
  }

  verify(hash: string, password: Password): Promise<boolean> {
    return this.bounded(() => this.inner.verify(hash, password));
  }

  needsRehash(hash: string): boolean {
    return this.inner.needsRehash(hash);
  }

  private async bounded<T>(work: () => Promise<T>): Promise<T> {
    if (this.running >= this.bounds.concurrent) {
      if (this.waiting.length >= this.bounds.queued) throw new PasswordHasherBusyError();
      // The slot is handed over by the finishing hash (see `finally`), so `running` already counts this one.
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.running += 1;
    }
    try {
      return await work();
    } finally {
      const next = this.waiting.shift();
      if (next === undefined) this.running -= 1;
      else next();
    }
  }
}
