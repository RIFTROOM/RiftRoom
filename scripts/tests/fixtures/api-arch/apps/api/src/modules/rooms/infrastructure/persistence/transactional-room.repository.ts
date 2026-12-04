// ALLOWED (B5): a repository uses the transaction machinery and platform/database.
import { TransactionHost } from '@nestjs-cls/transactional';
import { adapter } from '../../../../platform/database/prisma-client.js';
export const repository = { adapter, host: TransactionHost };
