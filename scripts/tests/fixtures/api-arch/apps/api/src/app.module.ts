// VIOLATION api-prisma-only-in-database-or-infrastructure (B5): the composition root does not activate the
// database itself; only a module's infrastructure that needs it does (Stage 5.3b).
import { DatabaseModule } from './platform/database/database.module.js';
export const AppModule = { imports: [DatabaseModule] };
