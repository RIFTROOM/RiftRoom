import { Inject, Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { PrismaTransactionalClient, TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { ClsService } from 'nestjs-cls';
import { UnitOfWorkClosedError } from '../../shared/unit-of-work.js';
import type { PrismaClient } from './prisma-client.js';

/** What repositories query through: inside a unit of work the transaction client, otherwise the shared client. */
export type PrismaTransactionClient = PrismaTransactionalClient<PrismaClient>;
export type PrismaTransactionHost = TransactionHost<TransactionalAdapterPrisma<PrismaClient>>;

/** Per-unit-of-work state, kept in the CLS context of that unit of work. */
export interface UnitOfWorkState {
  readonly tx: PrismaTransactionClient;
  open: boolean;
  rollbackOnly: boolean;
  failure?: unknown;
}

export const UNIT_OF_WORK_STATE = Symbol('riftroom.unitOfWork');

/**
 * The client a repository in `modules/<module>/infrastructure` uses (rule B5). Inside `UnitOfWork.run` it
 * is always the transaction client of that unit of work — never a silent fallback to the regular client:
 * after the unit of work has finished it throws UnitOfWorkClosedError, and if the transaction host
 * disagrees with the unit of work (e.g. something suspended the transaction) it throws as well. Outside
 * any unit of work it is the one Nest-managed client, for plain reads.
 */
@Injectable()
export class TransactionalPrisma {
  constructor(
    @Inject(TransactionHost) private readonly txHost: PrismaTransactionHost,
    @Inject(ClsService) private readonly cls: ClsService,
  ) {}

  get client(): PrismaTransactionClient {
    const state = this.cls.get<UnitOfWorkState | undefined>(UNIT_OF_WORK_STATE);
    if (state === undefined) return this.txHost.tx;
    if (!state.open) throw new UnitOfWorkClosedError();
    if (this.txHost.tx !== state.tx) throw new Error('The active transaction does not belong to the current unit of work');
    return state.tx;
  }
}
