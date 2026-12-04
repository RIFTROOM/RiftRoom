-- Stage 5.3a — the platform's database layout: one PostgreSQL schema per backend module
-- (ARCHITECTURE §5.5, `schemas` in prisma/schema/base.prisma). No tables: each module adds its own in its
-- own migrations. Written by hand because Prisma does not emit CREATE SCHEMA for a schema without
-- models; IF NOT EXISTS matches what Prisma generates once a module adds its first model.
CREATE SCHEMA IF NOT EXISTS "auth";
CREATE SCHEMA IF NOT EXISTS "users";
CREATE SCHEMA IF NOT EXISTS "social";
CREATE SCHEMA IF NOT EXISTS "chat";
CREATE SCHEMA IF NOT EXISTS "music";
CREATE SCHEMA IF NOT EXISTS "playlists";
CREATE SCHEMA IF NOT EXISTS "rooms";
CREATE SCHEMA IF NOT EXISTS "notifications";
