import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { IssuedToken, SessionTokens } from '../../application/ports/session-tokens.port.js';

const TOKEN_BYTES = 32;
/** 32 bytes in base64url without padding: exactly 43 characters of this alphabet. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;

/**
 * Opaque session tokens (SECURITY §2): 256 bits from the operating system's CSPRNG, base64url — safe in a cookie
 * value as it is. Stored and cached only as SHA-256 (lower-case hex): a fast hash is enough for a random 256-bit
 * secret, which cannot be guessed or brute-forced the way a password can.
 */
@Injectable()
export class CryptoSessionTokens implements SessionTokens {
  issue(): IssuedToken {
    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    return { token, hash: sha256(token) };
  }

  hashOf(token: string): string | null {
    return TOKEN_SHAPE.test(token) ? sha256(token) : null;
  }
}

function sha256(token: string): string {
  return createHash('sha256').update(token, 'ascii').digest('hex');
}
