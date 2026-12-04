// VIOLATION api-prisma-only-in-database-or-infrastructure (B5): start-up code does not use the driver.
import { Pool } from 'pg';
export const pool = new Pool();
