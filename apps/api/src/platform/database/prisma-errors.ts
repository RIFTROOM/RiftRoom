import { Prisma } from './generated/prisma/client.js';

/** Prisma's error code for a unique constraint violation (PostgreSQL SQLSTATE 23505). */
const UNIQUE_CONSTRAINT_VIOLATION = 'P2002';

/**
 * Whether `error` is a unique constraint violation of exactly the index / constraint `name` — so a
 * repository can turn "this e-mail is taken" into a domain error without mistaking another unique key
 * (the primary key, say) for it. Anything else — another constraint, another error — is `false`, and the
 * repository rethrows it unchanged.
 *
 * With a driver adapter (Prisma 7, @prisma/adapter-pg) the name is in
 * `meta.driverAdapterError.cause.constraint.index` (from the PostgreSQL error); Prisma's own engine put
 * it in `meta.target`. Both are read defensively: the shape is Prisma's, not ours. Proven against a real
 * PostgreSQL by the users repository integration test (test/containers).
 */
export function isUniqueConstraintViolation(error: unknown, name: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== UNIQUE_CONSTRAINT_VIOLATION) return false;
  return violatedConstraint(error.meta) === name;
}

function violatedConstraint(meta: Record<string, unknown> | undefined): string | undefined {
  const index = field(field(field(field(meta, 'driverAdapterError'), 'cause'), 'constraint'), 'index');
  if (typeof index === 'string') return index;
  const target = field(meta, 'target');
  return typeof target === 'string' ? target : undefined;
}

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined;
}
