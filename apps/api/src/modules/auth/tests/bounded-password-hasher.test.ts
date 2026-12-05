import { describe, expect, it } from 'vitest';
import { PasswordHasherBusyError, type PasswordHasher } from '../application/ports/password-hasher.port.js';
import type { Password } from '../domain/password.js';
import { BoundedPasswordHasher } from '../infrastructure/security/bounded-password-hasher.js';

/** A hasher whose hashes finish only when the test says so. */
class ManualHasher implements PasswordHasher {
  readonly started: (() => void)[] = [];
  running = 0;
  peak = 0;

  hash(password: Password): Promise<string> {
    this.running += 1;
    this.peak = Math.max(this.peak, this.running);
    return new Promise((resolve) =>
      this.started.push(() => {
        this.running -= 1;
        resolve(`h:${password}`);
      }),
    );
  }

  verify(): Promise<boolean> {
    return this.hash('x' as Password).then(() => true);
  }

  needsRehash(hash: string): boolean {
    return hash === 'old';
  }
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

describe('BoundedPasswordHasher', () => {
  it('runs at most `concurrent` at once, queues up to `queued`, refuses the next at once', async () => {
    const inner = new ManualHasher();
    const hasher = new BoundedPasswordHasher(inner, { concurrent: 2, queued: 1 });

    const results = [hasher.hash('a' as Password), hasher.hash('b' as Password), hasher.verify('h', 'c' as Password)];
    await expect(hasher.hash('d' as Password)).rejects.toBeInstanceOf(PasswordHasherBusyError);
    await tick();
    expect(inner.running).toBe(2);

    inner.started.shift()!();
    await tick();
    expect(inner.running).toBe(2); // the queued one took the slot
    while (inner.started.length > 0) {
      inner.started.shift()!();
      await tick();
    }
    expect(await Promise.all(results)).toEqual(['h:a', 'h:b', true]);
    expect(inner.peak).toBe(2);

    // Everything finished: the full capacity is free again.
    const again = [hasher.hash('e' as Password), hasher.hash('f' as Password), hasher.hash('g' as Password)];
    await tick();
    while (inner.started.length > 0) {
      inner.started.shift()!();
      await tick();
    }
    expect(await Promise.all(again)).toEqual(['h:e', 'h:f', 'h:g']);
  });

  it('a failing hash frees its slot', async () => {
    const failing: PasswordHasher = { hash: () => Promise.reject(new Error('boom')), verify: () => Promise.resolve(false), needsRehash: () => false };
    const hasher = new BoundedPasswordHasher(failing, { concurrent: 1, queued: 0 });
    await expect(hasher.hash('a' as Password)).rejects.toThrow('boom');
    await expect(hasher.hash('a' as Password)).rejects.toThrow('boom');
  });

  it('needsRehash passes straight through', () => {
    const hasher = new BoundedPasswordHasher(new ManualHasher());
    expect(hasher.needsRehash('old')).toBe(true);
    expect(hasher.needsRehash('new')).toBe(false);
  });
});
