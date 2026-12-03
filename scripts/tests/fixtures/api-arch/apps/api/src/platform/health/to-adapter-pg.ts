// VIOLATION api-prisma-only-in-database-or-infrastructure (B5): other platform parts (health, http, …) do
// not open database connections of their own.
import { PrismaPg } from '@prisma/adapter-pg';
export const own = PrismaPg;
