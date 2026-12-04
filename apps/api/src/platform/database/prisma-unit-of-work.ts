import { Inject, Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { ClsService } from 'nestjs-cls';
import { UnitOfWorkClosedError, UnitOfWorkRollbackError, type UnitOfWork } from '../../shared/unit-of-work.js';
import { UNIT_OF_WORK_STATE, type PrismaTransactionHost, type UnitOfWorkState } from './transactional-prisma.js';

/**
 * UnitOfWork over @nestjs-cls/transactional and its Prisma adapter: an interactive `$transaction` of the
 * one Nest-managed PrismaClient, carried to repositories through the CLS (AsyncLocalStorage) context of
 * the unit of work. No HTTP middleware is involved: `withTransaction` opens its own CLS context.
 * Semantics (joining, rollback-only, closed) — see src/shared/unit-of-work.ts.
 */
@Injectable()
export class PrismaUnitOfWork implements UnitOfWork {
  constructor(
    @Inject(TransactionHost) private readonly txHost: PrismaTransactionHost,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  run<T>(work: () => Promise<T>): Promise<T> {
    const outer = this.cls.get<UnitOfWorkState | undefined>(UNIT_OF_WORK_STATE);
    return outer === undefined ? this.begin(work) : this.join(outer, work);
  }

  private begin<T>(work: () => Promise<T>): Promise<T> {
    return this.txHost.withTransaction(async () => {
      if (!this.txHost.isTransactionActive()) throw new Error('No transaction was started for the unit of work');
      const state: UnitOfWorkState = { tx: this.txHost.tx, open: true, rollbackOnly: false };
      this.cls.set(UNIT_OF_WORK_STATE, state);
      try {
        const result = await work();
        // A nested run failed and its error was caught: commit nothing.
        if (state.rollbackOnly) throw new UnitOfWorkRollbackError(state.failure);
        return result;
      } finally {
        state.open = false;
      }
    });
  }

  private async join<T>(outer: UnitOfWorkState, work: () => Promise<T>): Promise<T> {
    if (!outer.open) throw new UnitOfWorkClosedError();
    try {
      return await work();
    } catch (error) {
      if (!outer.rollbackOnly) outer.failure = error;
      outer.rollbackOnly = true;
      throw error;
    }
  }
}
