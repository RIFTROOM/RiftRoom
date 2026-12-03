import { describe, expect, it } from 'vitest';
import { createPrismaClient } from '../src/platform/database/prisma-client.js';

const SECRET = 'DB-PASSWORD-MARKER-8c03';
// Port 1 on the loopback interface: nothing listens there, so a connection attempt fails at once.
const UNREACHABLE = `postgresql://riftroom:${SECRET}@127.0.0.1:1/riftroom`;

/** Everything an error could leak through: its text, stack, cause chain and own enumerable fields. */
function errorText(error: unknown): string {
  const parts: string[] = [];
  for (let current: unknown = error, depth = 0; current !== undefined && current !== null && depth < 5; depth += 1) {
    if (current instanceof Error) {
      parts.push(String(current), current.stack ?? '', JSON.stringify(current));
      current = current.cause;
    } else {
      parts.push(String(current));
      current = undefined;
    }
  }
  return parts.join('\n');
}

describe('createPrismaClient', () => {
  it('builds a client without opening a connection', async () => {
    const prisma = createPrismaClient({ connectionString: UNREACHABLE });
    expect(typeof prisma.$queryRaw).toBe('function');
    await expect(prisma.$disconnect()).resolves.toBeUndefined();
  });

  it('a failed connection rejects the query, and the error does not carry the password', async () => {
    const prisma = createPrismaClient({ connectionString: UNREACHABLE });
    try {
      const error: unknown = await prisma.$queryRaw`SELECT 1`.then(
        () => undefined,
        (rejection: unknown) => rejection,
      );
      expect(error).toBeInstanceOf(Error);
      expect(errorText(error)).not.toContain(SECRET);
    } finally {
      await prisma.$disconnect();
    }
  });
});
