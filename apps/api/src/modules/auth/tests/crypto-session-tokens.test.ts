import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CryptoSessionTokens } from '../infrastructure/security/crypto-session-tokens.js';

const tokens = new CryptoSessionTokens();

describe('CryptoSessionTokens (SECURITY §2)', () => {
  it('issues 256-bit base64url tokens with their SHA-256 hash', () => {
    const { token, hash } = tokens.issue();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(hash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('never issues the same token twice in a large sample', () => {
    const seen = new Set(Array.from({ length: 10_000 }, () => tokens.issue().token));
    expect(seen.size).toBe(10_000);
  });

  it('hashes a well-formed token the same way, and nothing else', () => {
    const { token, hash } = tokens.issue();
    expect(tokens.hashOf(token)).toBe(hash);
    for (const bad of ['', token.slice(1), `${token}A`, `${token.slice(1)}=`, `${token.slice(1)}+`, ' '.repeat(43), hash]) {
      expect(tokens.hashOf(bad)).toBeNull();
    }
  });
});
