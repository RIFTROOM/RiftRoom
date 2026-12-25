<div align="center">

# RIFTROOM

**A space for music, connection, and listening together.**

**ONE SPACE. ENDLESS SOUND.**

Music · Conversations · Listening Rooms

[Vision](docs/PRODUCT.md) · [Design](docs/DESIGN.md) · [Architecture](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Contributing](CONTRIBUTING.md)

![Status](https://img.shields.io/badge/status-active%20development-00D5E9?style=flat-square&labelColor=08090B) ![Stack](https://img.shields.io/badge/React%20%2B%20TypeScript-000000?style=flat-square&labelColor=08090B) ![Architecture](https://img.shields.io/badge/modular%20monolith-14171A?style=flat-square&labelColor=08090B)

</div>

---

## The idea

RIFTROOM brings **music and conversation into one living workspace**. Discover tracks, talk without leaving the moment, and — as the product evolves — listen with friends in synchronized rooms.

The interface is Apple-inspired dark minimalism: black and graphite surfaces, white type, no neon. The workspace is a social feed with **Chat** and **Music** one step away.

> **Development preview, not a public release.** Features mentioned as a vision below are not necessarily implemented yet.

## What is available today

| Area | Current state |
|:--|:--|
| **Design system** | Implemented: tokens, UI primitives, Storybook, accessible component stories |
| **Web app** | Implemented: React application shell, routing, Workspace UI |
| **Dynamic Workspace** | Implemented: URL-driven Dock / Stage placement of demo Chat and Music surfaces |
| **Chat** | Demo interface; no real messaging service yet |
| **Music** | Silent demo by default. Local opt-in (Stage 8): real playback of RIFTROOM's own audio library — search, queue, likes, seek — over one audio engine per tab |
| **Auth** | Demo session only: sign-in, registration, verification and reset as local demo flows; no backend |
| **Realtime** | Local opt-in only (Stage 7): one authenticated WebSocket per tab, server time, presence, session revocation disconnects sockets; not in the demo |
| **Listening Rooms** | Planned; not production features |

Development happens in **`mvp`**; reviewed work is synchronized into **`dev`**. **`main`** is the stable/release branch and is not a reflection of the latest MVP progress.

## The experience

**01 — Home.** A social feed in the main area; Chat and Music open as their own pages.

**02 — The Dock.** Chat and Music stay close, move between compact and expanded placements, and obey one layout model.

**03 — Together.** Listening Rooms, shared queues, realtime presence and social features form the longer-term product vision.

## Technology

| Layer | Tools |
|:--|:--|
| Web | React, TypeScript, Vite, React Router |
| UI | Tailwind CSS, shadcn/ui, Radix, Storybook |
| API foundation | NestJS |
| Contracts | Zod |
| Monorepo | npm Workspaces, Turborepo |
| Quality | Vitest, architecture rules, GitHub Actions |

Architecture: **modular monolith + ports and adapters**. Domain rules remain independent of React, routing, HTTP and infrastructure. The design system is a reusable presentation package, not an application layer.

## Monorepo

~~~text
apps/
  web/         React web app and Workspace modules
  api/         NestJS API foundation
  storybook/   UI components and visual states
packages/
  ui/          Design system
  contracts/   Shared validated contracts
  config/      Shared tooling configuration
docs/          Architecture, design, roadmap, ADRs
~~~

## Run locally

Requires the Node.js version from **`.nvmrc`** and npm version declared in **`package.json`**. Follow `.npmrc` install policies.

~~~bash
npm ci
npm run dev
~~~

By default, web is served at **http://localhost:5173**, API health at **http://localhost:3000/api/health**, and Storybook via:

~~~bash
npm run storybook
~~~

### API configuration

The API validates its environment once at start-up, before the Nest application is created (`apps/api/src/platform/config/api-config.ts`, Zod). An invalid value stops the process with a non-zero exit code and an `ApiConfigError` that names the key and its requirement — never the value.

| Variable | Default | Requirement |
|---|---|---|
| `RIFTROOM_API_PORT` | `3000` (also when empty) | integer from 1 to 65535 |
| `RIFTROOM_ALLOWED_ORIGINS` | none | comma-separated exact origins (`https://riftroom.example,http://localhost:5173`): scheme, host, optional port, no path. The Origin allowlist for state-changing requests ([HTTP layer](#http-layer)) |
| `RIFTROOM_AUTH_HTTP` | `disabled` (also when empty) | `enabled` or `disabled`. `enabled` turns on the registration and e-mail verification endpoints ([Registration and e-mail verification](#registration-and-e-mail-verification)), which then require `DATABASE_URL`, `REDIS_URL` and the mail settings |

The generic `PORT` is ignored on purpose: tools set it for other processes (e.g. Vite), so the API would race for their port. The Vite dev proxy follows `RIFTROOM_API_PORT` too.

~~~bash
RIFTROOM_API_PORT=4000 npm run dev
~~~

### API logs

The API writes structured JSON logs to stdout with Pino (`apps/api/src/platform/observability`), one object per line. Each completed HTTP request gives exactly one record:

~~~json
{"level":"info","time":"…","service":"riftroom-api","http":{"method":"GET","route":"/api/health","statusCode":200,"durationMs":0.64},"msg":"request completed"}
~~~

`route` is the route template, never the concrete URL; requests that match no route are logged as `<unmatched>`. URLs with query strings, headers (including `Authorization` and cookies), request / response bodies and the environment are never logged. As a second line of defence, known secret fields (`authorization`, `cookie`, `password`, `token`, `secret`, `apiKey`, …) are redacted to `[REDACTED]`.

Nest's own log calls carry free-form text (error messages, stacks, causes, objects), which `redact` cannot see into, so none of it is forwarded. Only two start-up messages are kept, matched exactly (`nest.starting`, `nest.started`); warnings and errors become fixed records (`nest.warning`, `nest.error`, `nest.fatal`) with the level and, when it is a known Nest class, the context — never the message or stack. Other Nest messages are dropped. Error details therefore do not appear in the logs yet; adding them needs explicitly safe fields.

### Local infrastructure (Docker Compose, development only)

`infrastructure/docker/compose.dev.yml` runs the local services. It is **not** a production configuration: ports are published on `127.0.0.1` only, credentials are throw-away local values, images are pinned by digest. The running API does not use these services yet: Prisma migrations work against the PostgreSQL service (see [Database](#database-prisma)); Redis / Mailpit clients come later.

| Service | Image | Host address | Data |
|---|---|---|---|
| PostgreSQL | `postgres:18.7-trixie` | `127.0.0.1:5432` — db / user `riftroom`, password `riftroom_dev` | named volume `postgres-data` at `/var/lib/postgresql` (PostgreSQL 18 layout) |
| Redis | `redis:8.12.0` | `127.0.0.1:6379`, no password (local only) | named volume `redis-data` at `/data`; AOF (`appendonly yes`, `appendfsync everysec`), `maxmemory-policy noeviction` |
| Mailpit | `axllent/mailpit:v1.34.1` | SMTP `127.0.0.1:1025`, web UI / API `http://127.0.0.1:8025` | none (development trap: nothing is delivered) |

Redis is the development default while decision **A-5 (Redis or Valkey) is open**; the API will only use `REDIS_URL`, which works with both.

~~~bash
docker compose -f infrastructure/docker/compose.dev.yml up -d --wait
docker compose -f infrastructure/docker/compose.dev.yml exec postgres pg_isready -h 127.0.0.1 -U riftroom -d riftroom
docker compose -f infrastructure/docker/compose.dev.yml exec -e PGPASSWORD=riftroom_dev postgres psql -h 127.0.0.1 -U riftroom -d riftroom -tAc 'SELECT 1'
docker compose -f infrastructure/docker/compose.dev.yml exec redis redis-cli ping
docker compose -f infrastructure/docker/compose.dev.yml exec redis redis-cli config get maxmemory-policy
curl -fsS http://127.0.0.1:8025/readyz                                     # Mailpit; send mail to smtp://127.0.0.1:1025
docker compose -f infrastructure/docker/compose.dev.yml down             # keep data; add --volumes to drop it
~~~

CI (`.github/workflows/compose-dev.yml`) validates the file and the development-only policy, starts the services in a temporary compose project on a GitHub-hosted Linux runner, runs the same checks and removes that project.

### Database (Prisma)

Prisma 7.10.1 with the `@prisma/adapter-pg` driver adapter (Stage 5.3a–b). The API start-up and `/api/health` do **not** depend on the database: `AppModule` does not activate it, so the API runs as before without `DATABASE_URL`. `DATABASE_URL` is read only by the Prisma CLI and by `loadDatabaseConfig()` (`apps/api/src/platform/config/database-config.ts`).

| Path (`apps/api/`) | What |
|---|---|
| `prisma.config.ts` | Prisma CLI config: schema folder, migrations folder, `DATABASE_URL` from the environment (no `.env` loading) |
| `prisma/schema/base.prisma` | generator (`prisma-client`, ESM) and datasource; one PostgreSQL schema per backend module (`multiSchema`). Modules add `prisma/schema/<module>.prisma` |
| `prisma/schema/users.prisma` | schema `users` (Stage 5.6, 6.1): `User` — id (UUIDv7 from the application), unique lower-case email, role, status, `email_verified_at`, `created_at`; optional `Profile` (unique canonical handle, display name) and `Privacy` (PROF-3 settings) |
| `prisma/schema/auth.prisma` | schema `auth` (Stage 6.2): `Credential` (Argon2id hash only) and `Session` (SHA-256 token hash only, expiry, revocation); `user_id` is a real foreign key to `users.users(id)`, `ON DELETE RESTRICT` (no cascade, no orphans); its Prisma relation fields (`fk_*`) exist only for the constraint and no code may name them (rule B6) |
| `prisma/migrations/` | Prisma Migrate history, expand-only: the empty module schemas, `users.users`, account / profile / privacy, credentials / sessions. Database CHECK constraints guard the canonical handle, NFC display names and hash formats; foreign keys tie credentials and sessions to existing accounts |
| `src/platform/database/prisma-client.ts` | `createPrismaClient({ connectionString })` — the only place that builds a client; used only by `platform/database` and `modules/*/infrastructure` (rule B5, `check:arch`) |
| `src/platform/database/database.module.ts`, `prisma.service.ts` | **explicit activation** in Nest: a module's infrastructure imports `DatabaseModule` and injects `PrismaService` (`.client`). One client and one pool per application, whoever imports it; no connection at start-up (first query connects); the pool is closed on `app.close()` after the HTTP server stops. A missing or invalid `DATABASE_URL` fails the activation with `ApiConfigError` (key and requirement, never the value). Only `platform/database` and `modules/*/infrastructure` may import it (B5) |
| `src/shared/unit-of-work.ts`, `src/platform/database/unit-of-work.module.ts` | **Unit of Work** (Stage 5.3c). Use cases depend on the ORM-neutral `UnitOfWork` port (`UNIT_OF_WORK`, `run(work)`); a module's infrastructure imports `UnitOfWorkModule` (explicit activation, B5) and its repositories query through `TransactionalPrisma.client` — the transaction client inside a unit of work, never a silent fallback. One interactive transaction of the Nest-managed client per unit of work (`@nestjs-cls/transactional` + Prisma adapter, PostgreSQL default READ COMMITTED). Nested `run` joins the outer transaction (no savepoints); a nested failure rolls the whole unit of work back even if caught (`UnitOfWorkRollbackError`); work that outlives `run` fails with `UnitOfWorkClosedError`. No HTTP middleware: the API start-up is unchanged |
| `src/modules/users/` | accounts, profiles and privacy, and the documented module template ([API_MODULE_TEMPLATE.md](docs/implementation/API_MODULE_TEMPLATE.md)): domain, `UserRepository` port, Prisma adapter through `TransactionalPrisma`, `UsersFacade` for other modules. **Internal**: no endpoints or UI, and `AppModule` does not import it — the API still starts without `DATABASE_URL` |
| `src/modules/auth/` | credentials and sessions (Stage 6.2, [Accounts and sessions](#accounts-and-sessions-backend-internal)); registration and e-mail verification (Stage 6.3, opt-in, [Registration and e-mail verification](#registration-and-e-mail-verification)); sign-in / sign-out (Stage 6.4); password reset (Stage 6.5, [Password reset](#password-reset)); session list and revocation (Stage 6.6, [Sessions](#sessions)); session state for the web app (Stage 6.7, [Web app on the real API](#web-app-on-the-real-api-local-opt-in)) |
| `src/platform/database/generated/` | generated Prisma Client, **not committed**: `npm run db:generate` (Turbo runs it before `build`, `typecheck`, `test`, `dev`; `check:arch` runs it first) |

`DATABASE_URL` is a secret (it holds the password): pass it through the environment, never log or commit it. For the local compose database (throw-away values from the table above):

~~~bash
export DATABASE_URL='postgresql://riftroom:riftroom_dev@127.0.0.1:5432/riftroom'
npm run db:migrate:deploy --workspace @riftroom/api   # apply pending migrations
npm run db:migrate:status --workspace @riftroom/api
npm run test:db                                       # needs a migrated database; Turbo builds @riftroom/contracts and generates the client first
~~~

CI (`.github/workflows/database.yml`) starts a fresh PostgreSQL 18 (the `postgres` service of `compose.dev.yml`) in a temporary compose project on a GitHub-hosted runner, checks that it starts empty, runs `prisma migrate deploy` from zero, runs it again (nothing re-applied, same `_prisma_migrations` rows), checks `migrate status` and that the database has no drift from `prisma/schema`, runs `test:db` (queries through PrismaClient and through the Nest-managed `PrismaService` of the whole API, then checks that `app.close()` ended its server-side connection; UnitOfWork with real writes in a test-only schema: commit, rollback, isolation of concurrent transactions, nesting), checks that the test schema is gone and there is still no drift, checks that no command output contains the password, and removes the project. `DATABASE_URL` is masked in the logs.

### Redis and readiness

Redis through `ioredis` 6.1.0 (Stage 5.4). Redis is the **development default** only: decision A-5 (Redis or Valkey) is still open, and the API uses nothing but `REDIS_URL`, which works with both. As with the database, the API start-up and `/api/health` do **not** depend on Redis: `AppModule` does not activate it.

| Path (`apps/api/src/platform/`) | What |
|---|---|
| `config/redis-config.ts` | `loadRedisConfig()` — `REDIS_URL` (`redis://` or `rediss://`); a missing or invalid value fails the activation with `ApiConfigError` (key and requirement, never the value) |
| `redis/redis-client.ts` | `createRedisClient()` — the only place that builds a client, with a bounded, fail-fast policy: no offline queue (a command during an outage is rejected at once, never queued and replayed), no per-command retries or re-sends, 2 s connect / 1 s command / 1 s socket-close deadlines, reconnection for ever with backoff capped at 2 s. Errors never reach stderr (they carry host and port) |
| `redis/redis.module.ts`, `redis.service.ts` | **explicit activation**: a module's infrastructure imports `RedisModule` and injects `RedisService` (`.client`). One client per application; it connects after start-up without blocking it; `app.close()` sends `QUIT` and closes the connection for good within ~2.5 s even when Redis is frozen. Only `platform/redis` and `modules/*/infrastructure` may import it; `ioredis` / BullMQ / Socket.IO only in `platform/**` and module adapters (rule B7, `check:arch`) |
| `health/` | `GET /api/health` — liveness, unchanged. `GET /api/health/ready` — readiness: **200** when PostgreSQL (`SELECT 1`) and Redis (`PING`) both answer, otherwise **503**. Each store is `up`, `down` (failed or no answer within 2 s) or `inactive` (not activated in this process); the body is only these states (`ReadinessResponse` in `@riftroom/contracts`) — no error text, host, port or URL. At most one check per store is in flight, so polling a failing store cannot pile up queries |

**TTL rule.** Redis runs with `maxmemory-policy noeviction` (ARCHITECTURE §9.2): nothing is ever evicted, so every cache key must expire. Write cache entries with `RedisService.setWithTtl(key, value, ttlSeconds)` — one `SET … EX` command, TTL from 1 s to 30 days — or its variants `setWithTtlIfAbsent` (`SET … EX … NX`) and `setManyWithTtl` (several `SET … EX` in one `MULTI` / `EXEC`), never with a bare `SET`.

Until a business module activates the stores (Stage 6+), the running API reports `/api/health/ready` as **503** with both `inactive`: it is live, but not ready for features that need data.

~~~bash
export REDIS_URL='redis://127.0.0.1:6379'   # the local compose Redis (no password, 127.0.0.1 only)
npm run test:db                             # also needs DATABASE_URL; adds only riftroom_test:<random>: keys and deletes them
~~~

CI (`.github/workflows/database.yml`, "Database (Prisma) and Redis") starts fresh PostgreSQL 18 and Redis in one throw-away compose project and, besides the database checks above, runs `test:db` with Redis (PING, `SET … EX` and `TTL`, readiness 200 with both stores up, the Redis connection gone after `app.close()`), then the outage tests (`npm run test:outage`, CI only — they refuse to run outside a `riftroom-db-ci-*` project): PostgreSQL and Redis each **stopped** and **frozen** under one running API — readiness turns 503 for exactly that store with every answer within 3 s, and returns to 200 by itself; Redis unavailable at start-up; no write backlog during a Redis outage; `app.close()` within its bound while Redis is frozen. Then it starts the real built API process without `DATABASE_URL` / `REDIS_URL` (`/api/health` 200, `/api/health/ready` 503 with both `inactive`, clean exit on SIGTERM), and re-checks migrations, drift and leftover test keys after the restarts.

### Integration tests (Testcontainers)

Integration tests run on **throw-away containers** (Stage 5.5): every `*.int.test.ts` file starts its own clean PostgreSQL 18 (all migrations applied from zero) and / or Redis from the images pinned in `compose.dev.yml`, and removes them afterwards. They need a Docker-compatible runtime and never touch your own database: `DATABASE_URL` and `REDIS_URL` are removed from the environment before the tests start; each container gets a random password and keeps its data on tmpfs.

~~~bash
npm run test:containers   # builds @riftroom/contracts, generates the Prisma Client, runs apps/api/vitest.containers.config.ts
~~~

| Path (`apps/api/`) | What |
|---|---|
| `test/containers/preset.ts` | `startPostgres()` (+ `prisma migrate deploy`), `startRedis()`, `startMailpit()` (Stage 6.3), `migrateDeploy()` (optionally only `upTo` a given migration, to test an upgrade); `stop()` in `afterAll`. If the test process dies, the Testcontainers reaper removes the containers |
| `src/modules/users/infrastructure/persistence/prisma-user.repository.int.test.ts` | the users repository on real PostgreSQL: port contract, unit of work, a race for one e-mail |
| `src/modules/users/infrastructure/persistence/users-constraints.int.test.ts` | `UsersFacade` end to end; handle uniqueness in any letter case (also a race), Ukrainian display names, the CHECK constraints, nothing private in public profiles |
| `src/modules/users/infrastructure/persistence/users-migration.int.test.ts` | the upgrade from Stage 5 data: migrations up to Stage 5.6, existing users inserted, then the rest — rows unchanged, no made-up profiles |
| `test/containers/auth-users-foreign-keys.int.test.ts` | the foreign keys `auth → users.users` at the database level, on a fresh install and on an upgrade from Stage 5 data: refused for a missing account, accepted for an existing one, no delete of an account that still has a password or a session, no orphans |
| `src/modules/auth/infrastructure/auth.int.test.ts` | `auth` on PostgreSQL + Redis: port contracts, Argon2id credentials, sessions through `SessionGuard`, cache, expiry, revocation, Redis and PostgreSQL outages |
| `test/containers/auth-registration.int.test.ts` | registration and verification through the real API on PostgreSQL + Redis + **Mailpit**: real SMTP delivery read back through Mailpit's API, neutral answers, concurrency, expiry, limits, a stuck mail server, Redis down, no secrets in logs |
| `test/containers/auth-email-tokens.int.test.ts` | `auth.email_tokens` on a fresh install and on an upgrade from Stage 6.2 data: foreign key, CHECK constraints |
| `test/containers/{postgres,redis}-preset.int.test.ts` | migrations from zero; Redis with AOF / `noeviction` and the Nest-managed client |

CI runs them in the job "Integration tests (Testcontainers — PostgreSQL 18, Redis 8)" of `.github/workflows/database.yml`, with decoy `DATABASE_URL` / `REDIS_URL` that point nowhere, and then checks that no container or volume is left and that no URL with credentials was printed. Details: [API_MODULE_TEMPLATE.md](docs/implementation/API_MODULE_TEMPLATE.md#3-інтеграційні-тести-на-testcontainers-stage-55).

### Accounts and sessions (backend, internal)

Stage 6.1–6.2 lays the backend foundation of accounts and sessions — **without endpoints**: registration and e-mail verification arrive with Stage 6.3 (opt-in, see below), sign-in and sign-out with Stage 6.4, and the web app still runs on its demo adapters. Neither module is imported by `AppModule`, so the API, `/api/health`, `/api/health/ready` (503 `inactive`) and the demo start exactly as before. Details: [USERS_AUTH_FOUNDATION.md](docs/implementation/USERS_AUTH_FOUNDATION.md).

| Piece | What |
|---|---|
| `UsersFacade` (`modules/users`) | `create`, `getById` (private account, for trusted modules), `getPublicProfiles(ids ≤ 100)` (only id, handle, display name), `getPrivacy`. Handle (P-6): Latin ASCII, stored lower-case, unique in any letter case; display name: any script, Unicode NFC, 2–40 characters |
| Passwords (`modules/auth`) | Argon2id via `@node-rs/argon2` 2.2.2 (OWASP minimum: 19 MiB, t=2, p=1), passwords 10–128 characters after NFKC, rehash when parameters change, equal timing for accounts without a password |
| Sessions (`modules/auth`) | opaque 256-bit tokens; PostgreSQL stores only the SHA-256 hash; 30 days sliding, 90 days absolute; Redis cache `session:{hash}` ≤ 5 min. Revocation writes cache marks before `revoked_at` and fails — revoking nothing — if Redis is unreachable; validation without Redis reads PostgreSQL; without PostgreSQL it fails (503), never passes |
| `SessionGuard`, `@CurrentUser()` (`platform/http/session`) | opt-in route guard over the `SessionValidator` port (implemented by `auth`): 401 `UNAUTHENTICATED` for no / bad / expired / revoked sessions, 503 when the answer cannot be determined; the handler gets `{ userId, sessionId }` only |

| Variable | Default | Allowed values |
|---|---|---|
| `RIFTROOM_SESSION_COOKIE_SECURE` | `true` | `true` — cookie `__Host-rr_session` (`HttpOnly; Secure; SameSite=Lax; Path=/`); `false` — `rr_session` without `Secure`, for plain-http localhost development only, refused when `NODE_ENV=production`. Read only when the `auth` module is activated |

### Registration and e-mail verification

Stage 6.3 adds the first auth endpoints (AUTH-1, AUTH-2) — **opt-in**: only with `RIFTROOM_AUTH_HTTP=enabled`. By default nothing changes: no database, Redis or mail is touched, and `/api/health`, readiness and the demo start as before. Sign-in and sign-out came with Stage 6.4 ([AUTH_LOGIN.md](docs/implementation/AUTH_LOGIN.md)) and password reset with Stage 6.5 ([below](#password-reset)); the web app uses them only through the local opt-in of Stage 6.7 ([below](#web-app-on-the-real-api-local-opt-in)). Details: [AUTH_REGISTRATION.md](docs/implementation/AUTH_REGISTRATION.md).

| Route (JSON only, else 415) | Success | Notes |
|---|---|---|
| `POST /api/auth/register` `{ email, handle, password, displayName? }` | 202 `{ "status": "accepted" }` | the same answer whether or not the address already has an account; account, password hash and verification token are created in one transaction, the mail is sent afterwards in the background. 400 for an invalid field or a too common password, 409 `HANDLE_TAKEN` |
| `POST /api/auth/email/resend` `{ email }` | 202 `{ "status": "accepted" }` | the same answer for any address; a new link supersedes the old one |
| `POST /api/auth/email/verify` `{ token }` | 200 `{ "status": "verified" }` | single use, atomic, idempotent (a used token answers 200 again); 400 `INVALID_VERIFICATION_TOKEN` when unknown, expired or superseded |

- Verification links are `<RIFTROOM_PUBLIC_WEB_ORIGIN>/verify-email#token=…`: 256 random bits, valid 24 hours, only their SHA-256 is stored; the token sits in the URL fragment, and opening the link changes nothing (the page posts the token).
- One account's resends and verifications are serialised by a per-account transaction lock (lock, then token rows, then the account row); token times come from PostgreSQL's clock, read after that lock. A resend re-checks under the lock: if the address was verified meanwhile, no link is issued and no mail is sent.
- Passwords: 10–128 characters and a local list of common passwords with pattern checks — nothing is sent anywhere.
- Limits (Redis, keys hold only hashes): register 10/h per IP and 5/h per address, resend 20/h per IP and 3/h per address, verify 30 per 10 min per IP; 429 with `Retry-After`. Redis down → 503 (fail closed). At most 4 Argon2id hashes run at once, 64 wait, more → 503.

| Variable (only read with `RIFTROOM_AUTH_HTTP=enabled`) | Requirement |
|---|---|
| `RIFTROOM_SMTP_URL` | `smtp://<loopback host>:<port>` — `127.0.0.1`, `localhost` or `[::1]`, no credentials. External SMTP is refused until the mail provider is chosen (A-6): use Mailpit (`smtp://127.0.0.1:1025`, UI on `http://127.0.0.1:8025`) |
| `RIFTROOM_MAIL_FROM` | `no-reply@riftroom.test` or `RiftRoom <no-reply@riftroom.test>` |
| `RIFTROOM_PUBLIC_WEB_ORIGIN` | exact origin of the web app for links in mails; `https://`, or `http://` for a loopback host |

A missing or invalid value stops the start (exit code 1, no port opened) with one log record `api.config_invalid` naming the keys and their requirements, never the values.

### Password reset

Stage 6.5 (AUTH-5), behind the same opt-in and production guard. Details: [AUTH_PASSWORD_RESET.md](docs/implementation/AUTH_PASSWORD_RESET.md).

| Route (JSON only, else 415) | Success | Notes |
|---|---|---|
| `POST /api/auth/password/forgot` `{ email }` | 202 `{ "status": "accepted" }` | the same answer for any address; only an active account gets a link `<RIFTROOM_PUBLIC_WEB_ORIGIN>/reset-password#token=…` (256 bits, 30 minutes, SHA-256 only, a newer link supersedes older ones) |
| `POST /api/auth/password/reset` `{ token, password }` | 200 `{ "status": "password_reset" }` | single use; the new password follows the registration policy; consuming the link, storing the new Argon2id hash and revoking **every** session happen in one transaction. No cookie, no automatic sign-in; a "password changed" notice is mailed after the commit. 400 `INVALID_RESET_TOKEN` / `INVALID_PASSWORD` / `PASSWORD_TOO_COMMON`; 503 if Redis or PostgreSQL fails (everything rolled back, the link can be retried) |

- Limits (Redis, hashed keys, fail closed): forgot 20/h per IP and 3/h per address, reset 30 per 10 min per IP.
- A sign-in that checked the old password while a reset was committing never gets a session: `auth.credentials.password_version` is re-checked under the credential row lock, and a rehash of an outdated hash is conditional on the hash it verified.

### Sessions

Stage 6.6 (AUTH-6), behind the same opt-in, for a signed-in **verified** account only (401 otherwise; an unverified account still signs out with `POST /api/auth/logout`). Details: [AUTH_SESSIONS.md](docs/implementation/AUTH_SESSIONS.md).

| Route | Success | Notes |
|---|---|---|
| `GET /api/auth/sessions` | 200 `{ sessions, truncated }` | the caller's own active sessions — current first, then most recently seen, at most 50: `id`, `current`, `createdAt`, `lastSeenAt` and `device: { kind, os, browser }` made of fixed values. Never the raw User-Agent, an IP address, a location, a token or a hash |
| `POST /api/auth/sessions/revoke` `{ sessionId }` | 204 | ends another session of the caller — for any id, another account's, an unknown and an already ended session change nothing and get the same answer. The current session's id gets 400 `BAD_REQUEST` and nothing changes: the current session ends only through `POST /api/auth/logout`, whose retry after a 503 completes the revocation |
| `POST /api/auth/sessions/revoke-others` `{}` | 200 `{ revoked }` | ends every other session of the caller; the current one always stays |

Revocation writes Redis marks first, then `revoked_at` (the Stage 6.2 protocol): a store failure answers 503 and reports nothing as done; a retry completes it. Ownership is enforced in the repository (`user_id` in the `UPDATE`), not only by filtering the answer. Since Stage 7 every ended session (logout, another session, all others, password reset) also gets `session.ended` and has its sockets disconnected on every API instance ([Realtime](#realtime-local-opt-in)).

### Web app on the real API (local opt-in)

Stage 6.7. The web app talks to these endpoints only in local development: `VITE_RIFTROOM_AUTH_HTTP=enabled npm run dev --workspace @riftroom/web`, against an API started with `RIFTROOM_AUTH_HTTP=enabled`, `RIFTROOM_SESSION_COOKIE_SECURE=false` and the web origin in `RIFTROOM_ALLOWED_ORIGINS` / `RIFTROOM_PUBLIC_WEB_ORIGIN`. Every build (`vite build --mode demo`) stays on the demo adapters, with no real-auth code in the bundle; there is no fallback between the two. `GET /api/auth/session` (read-only, `no-store`) answers `anonymous`, `verification_required` or `authenticated` with `{ id, handle, displayName }`, or 503. The real end-to-end scenario (Playwright → Vite → API → PostgreSQL / Redis / Mailpit, synthetic users) runs in `.github/workflows/web-auth-e2e.yml` (`npm run test:e2e:real --workspace @riftroom/web`, needs that stack). Details: [WEB_AUTH.md](docs/implementation/WEB_AUTH.md).

### Realtime (local opt-in)

Stage 7, only together with the auth opt-in above (the API creates no Socket.IO server and no presence without it; the demo build has no realtime code). Details: [REALTIME.md](docs/implementation/REALTIME.md).

- **Endpoint:** Socket.IO at `/ws`, WebSocket transport only (no long-polling, no sticky sessions), 64 KB frames. The exact `Origin` must be in `RIFTROOM_ALLOWED_ORIGINS` (checked before the upgrade); the session cookie is validated like REST. Sockets join `user:{id}` and `session:{id}`; the Redis adapter delivers events and disconnects across API instances. Commands are Zod-validated, rate-limited per socket and answered with an ack `{ ok, data } | { ok: false, code }`; connections per account are limited in Redis.
- **Web:** one `RealtimeClient` per tab, created only by the composition root (rule F6, `scripts/check-singletons.mjs` in `check:arch`), reconnecting with exponential backoff and jitter; navigation and moving widgets never open a second socket. `npm run dev` proxies `/ws` to the API.
- **Time:** each API instance aligns to Redis `TIME`; `time.ping` gives the room time, the web `ServerClock` measures its offset (min-RTT) after every (re)connect.
- **Presence:** `modules/presence` — online while any socket is open on any instance, offline only after a 10 s grace (a reload never flickers), leases with heartbeats so a crashed instance's sockets expire; every key has a TTL. Until friendships exist (Stage 9) changes are told to nobody.
- **Tests:** `apps/api/test/containers/{realtime,presence}.int.test.ts` run **two** API instances on shared PostgreSQL / Redis (Testcontainers); `apps/web/e2e-real/realtime-real.spec.ts` drives the real stack in Chrome.

### Music and playback (local opt-in)

Stage 8, only together with the auth opt-in above. Without it, `npm run dev` plays the songs you put into `.local/music` (ignored by Git): [LOCAL_MUSIC.md](docs/implementation/LOCAL_MUSIC.md). Details, the import manifest and the failure states: [PLAYBACK_MUSIC.md](docs/implementation/PLAYBACK_MUSIC.md).

- **Library:** set `RIFTROOM_MUSIC_STORAGE_DIR` (an absolute directory outside the repository). Unset, the catalogue is empty and the API starts as before. No audio is committed.
- **Test audio:** `npm run music:fixtures --workspace @riftroom/api -- <dir>` synthesises six neutral tracks from sine waves (no samples, no third-party material), for development and tests only.
- **Import:** `npm run music:import --workspace @riftroom/api -- [--check] <manifest.json>`, after `npm run build --workspace @riftroom/api`. Every track needs its origin, licence, basis and a person's approval; being AI-generated is an origin, not a permission. `--withdraw <id>` takes a track out at once.
- **API:** `/api/music/tracks` (search), `/tracks/:id/playback`, `/tracks/:id/audio` (HTTP Range), `/cover`, `/lyrics`, `/liked`, `/recent`, and `/api/playlists` — all behind the session; likes belong to one account.
- **Web:** one `PlaybackEngine` and one `<audio>` element per tab, outside React (rules F6 / F8): moving Music or navigating never interrupts or restarts the sound. Nothing starts without a press.
- **Tests:** `apps/api/test/containers/music.int.test.ts`; `apps/web/e2e-real/playback-real.spec.ts` and `sound-real.spec.ts` play real audio in Chrome (needs `RIFTROOM_E2E_MUSIC=1` and the imported fixtures). CI runs it in `.github/workflows/web-auth-e2e.yml` with fixtures synthesised and imported into a temporary directory of the runner.

### HTTP layer

`apps/api/src/platform/http/` (Stage 5.4), applied by `configureApp()` to every request, in this order:

| Step | What |
|---|---|
| Security headers | Helmet 8.3.0: `Strict-Transport-Security` (honoured by browsers over HTTPS only), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, no `X-Powered-By`. No Content-Security-Policy: the API returns JSON only; the CSP of the web app is a separate rollout |
| Origin guard | for every method except GET / HEAD / OPTIONS, **before the body is read**: an `Origin` header must exactly match an origin in `RIFTROOM_ALLOWED_ORIGINS`; without `Origin`, only `Sec-Fetch-Site: same-origin` passes; with neither the request is rejected. Rejection: 403 `FORBIDDEN`. Default allowlist: empty |
| Paths outside `/api` | 404 `NOT_FOUND` (an `ApiError`, not Express's HTML page) |
| Body limits | JSON up to 1 MB; URL-encoded up to 16 kB, parsed flat (no endpoint uses forms). Larger: 413 `PAYLOAD_TOO_LARGE`; malformed JSON: 400 `BAD_REQUEST` |
| Routes | unchanged prefix `/api`: `GET /api/health`, `GET /api/health/ready` (its own 200 / 503 `ReadinessResponse`, see [Redis and readiness](#redis-and-readiness)); with `RIFTROOM_AUTH_HTTP=enabled` also the [registration routes](#registration-and-e-mail-verification), sign-in / sign-out, the [password reset routes](#password-reset) and the [session routes](#sessions) |
| Error filter | every error response is `{ "error": { "code": "NOT_FOUND", "message": "The resource was not found." } }` — `ApiError` / `ErrorCode` in `@riftroom/contracts`, `Cache-Control: no-store`. The message is fixed per code: never the exception's message, stack, path, query or input. Unknown errors are 500 `INTERNAL`, logged as one fixed record — `event: http.unhandled_error`, `code: INTERNAL` and a static `category` (`unexpected` / `http_exception`); nothing is read from the exception (no name, message, stack or cause) |

For `npm run dev`, allow the Vite origin so that state-changing requests through the dev proxy pass (there are none yet):

~~~bash
RIFTROOM_ALLOWED_ORIGINS=http://localhost:5173 npm run dev
~~~

### Quality checks

~~~bash
npm run verify
npm run lint
npm run typecheck
npm run test
npm run build
npm run check:arch
~~~

`npm run check:arch` includes `scripts/check-prisma-boundaries.mjs` (rule B6: a module uses only the Prisma models of its own schema file). `npm run test:containers` needs Docker and is not part of `npm run test` (see [Integration tests](#integration-tests-testcontainers)). `npm run test:db` needs a real database and Redis and is not part of `npm run test` (see [Database](#database-prisma), [Redis](#redis-and-readiness)). On a shared database it only adds and removes its own objects: the Unit of Work tests create a schema with a unique per-run name (`riftroom_test_uow_<random>`, plain `CREATE SCHEMA`, nothing dropped beforehand) and drop only a schema that run created.

## Explore the project

| Document | Purpose |
|:--|:--|
| [Product](docs/PRODUCT.md) | Vision and user experience |
| [MVP](docs/MVP.md) | Demo scope and acceptance criteria |
| [Design](docs/DESIGN.md) | Pure-black visual language, cyan signal, Dynamic Workspace |
| [Architecture](docs/ARCHITECTURE.md) | Boundaries, composition, ports and adapters |
| [Roadmap](docs/ROADMAP.md) | Incremental stage planning |
| [Workspace Domain](docs/implementation/WORKSPACE_DOMAIN.md) | Current URL-driven Workspace implementation |
| [Backend module template](docs/implementation/API_MODULE_TEMPLATE.md) | The `users` module as the template; Prisma boundaries (B6); integration tests on Testcontainers |
| [Accounts and sessions](docs/implementation/USERS_AUTH_FOUNDATION.md) | Stage 6.1–6.2: users facade, handle policy P-6, Argon2id credentials, sessions and their cache |
| [Contribution guide](CONTRIBUTING.md) | Workflow and local checks |

## Project notes

This is a clean-room restart. The former implementation is retained separately in the **private** `RiftRoom-legacy` repository for historical reference only; its code, pnpm configuration and Module Federation setup are not copied into this project.

**No production music-provider integration or licenses are claimed.** Audio providers and launch requirements will be addressed before public release.

---

<div align="center">

**RIFTROOM** — made for the moments we share through sound.

</div>
