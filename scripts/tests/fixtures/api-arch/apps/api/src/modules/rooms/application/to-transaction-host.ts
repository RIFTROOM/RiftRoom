// VIOLATION api-prisma-only-in-database-or-infrastructure (B5): transaction types never reach application code.
import { TransactionHost } from '@nestjs-cls/transactional';
export const host = TransactionHost;
