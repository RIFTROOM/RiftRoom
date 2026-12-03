/*
 * Unit of Work — the transaction boundary of the application layer (ARCHITECTURE §5.2). ORM-neutral: no
 * database, Prisma or CLS type appears here, so a use case depends on this contract only. Each module's
 * `application/ports` uses it as its `UnitOfWork` port; the implementation lives in platform/database
 * and is reachable only from `modules/<module>/infrastructure` (rule B5).
 *
 * Semantics of `run(work)`:
 *
 * - Everything the repositories do while `work` runs is one database transaction: committed when `work`
 *   resolves, rolled back when it rejects (the rejection is passed on unchanged).
 * - **Nesting joins.** A `run` inside another `run` (for example another module's facade called from a
 *   use case) does not open a second transaction: it joins the outer one, and only the outermost `run`
 *   commits. There are no savepoints: if a nested `run` fails, the whole unit of work is marked
 *   rollback-only — even when the caller catches that error, the outermost `run` rolls everything back
 *   and rejects with `UnitOfWorkRollbackError` (`cause` = the first nested failure). A partial commit
 *   is never possible.
 * - Concurrent `run` calls (different requests or jobs) are separate transactions.
 * - Work must not outlive `run`: an operation started inside it and still running after it has finished
 *   fails with `UnitOfWorkClosedError` instead of silently using a connection outside the transaction.
 */
export interface UnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}

/** Nest injection token for the UnitOfWork port. */
export const UNIT_OF_WORK = Symbol('UnitOfWork');

/** The outermost `run` resolved, but a nested `run` had failed: everything was rolled back. */
export class UnitOfWorkRollbackError extends Error {
  override readonly name = 'UnitOfWorkRollbackError';

  constructor(cause: unknown) {
    super('A nested unit of work failed; the whole unit of work was rolled back', { cause });
  }
}

/** The unit of work has already finished: its transaction can no longer be used. */
export class UnitOfWorkClosedError extends Error {
  override readonly name = 'UnitOfWorkClosedError';

  constructor() {
    super('The unit of work has already finished; its transaction cannot be used any more');
  }
}
