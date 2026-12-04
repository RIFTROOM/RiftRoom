// VIOLATION api-prisma-only-in-database-or-infrastructure (B5): the domain never touches the CLS context.
import { ClsService } from 'nestjs-cls';
export const cls = ClsService;
