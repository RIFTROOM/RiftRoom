// VIOLATION api-prisma-only-in-database-or-infrastructure (B5): the shared kernel stays ORM- and CLS-free.
import { TransactionHost } from '@nestjs-cls/transactional';
export const host = TransactionHost;
