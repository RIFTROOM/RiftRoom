import { defineConfig } from 'prisma/config';

/*
 * Prisma CLI configuration (generate / migrate). Prisma 7 does not load `.env` files, and this file adds
 * no loader: DATABASE_URL comes from the environment only and is never printed here.
 *
 * `prisma generate` needs no database, so a missing DATABASE_URL is allowed; `prisma migrate *` then
 * fails with Prisma's own "datasource.url is required" error.
 */
const url = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema',
  migrations: { path: 'prisma/migrations' },
  ...(url === undefined || url === '' ? {} : { datasource: { url } }),
});
