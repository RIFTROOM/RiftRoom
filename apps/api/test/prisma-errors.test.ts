import { describe, expect, it } from 'vitest';
import { Prisma } from '../src/platform/database/generated/prisma/client.js';
import { isUniqueConstraintViolation } from '../src/platform/database/prisma-errors.js';

/*
 * The shapes below are what Prisma 7 builds; the real thing — a duplicate e-mail and a duplicate id on
 * PostgreSQL 18 — is proven by the users repository integration test (npm run test:containers).
 */
const known = (code: string, meta?: Record<string, unknown>) =>
  new Prisma.PrismaClientKnownRequestError('synthetic', { code, clientVersion: '7.10.1', meta });

const viaDriverAdapter = (index: string) =>
  known('P2002', { driverAdapterError: { cause: { kind: 'UniqueConstraintViolation', constraint: { index } } } });

describe('isUniqueConstraintViolation', () => {
  it('matches a unique violation of exactly the named index (driver adapter or engine shape)', () => {
    expect(isUniqueConstraintViolation(viaDriverAdapter('users_email_key'), 'users_email_key')).toBe(true);
    expect(isUniqueConstraintViolation(known('P2002', { target: 'users_email_key' }), 'users_email_key')).toBe(true);
  });

  it('does not match another unique key, such as the primary key', () => {
    expect(isUniqueConstraintViolation(viaDriverAdapter('users_pkey'), 'users_email_key')).toBe(false);
    expect(isUniqueConstraintViolation(known('P2002', { target: ['email'] }), 'users_email_key')).toBe(false);
  });

  it('does not match other errors, or a violation without a name', () => {
    expect(isUniqueConstraintViolation(known('P2003', { target: 'users_email_key' }), 'users_email_key')).toBe(false);
    expect(isUniqueConstraintViolation(known('P2002'), 'users_email_key')).toBe(false);
    expect(isUniqueConstraintViolation(new Error('users_email_key'), 'users_email_key')).toBe(false);
    expect(isUniqueConstraintViolation({ code: 'P2002', meta: { target: 'users_email_key' } }, 'users_email_key')).toBe(false);
    expect(isUniqueConstraintViolation(undefined, 'users_email_key')).toBe(false);
  });
});
