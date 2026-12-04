# Шаблон backend-модуля на прикладі `users` (Stage 5.5–5.6)

> **Дата:** 2026-12-04 · **Гілка:** `feat/mvp-users-foundation` → `mvp` · ROADMAP Stage 5.5, 5.6 · [ARCHITECTURE.md](../ARCHITECTURE.md) §5 · [PROJECT_STRUCTURE.md](../PROJECT_STRUCTURE.md) §2.2, §3.2, §3.4, §3.5 · [TECH_STACK.md](../TECH_STACK.md) §5, §9, §10
> **Статус:** мінімальний **внутрішній** модуль `users` — перша Prisma-модель і міграція в схемі `users`, репозиторій за портом, перевірки B6 / L5 / B3, Testcontainers-пресет і справжній інтеграційний тест репозиторію. Генератора модулів немає: цей документ і код `users` — зразок.
>
> **Оновлення Stage 6.1–6.2:** модуль розширено профілем, приватністю й `UsersFacade`; з'явився другий модуль `auth` і перша міжмодульна залежність (B2) — [USERS_AUTH_FOUNDATION.md](USERS_AUTH_FOUNDATION.md). Структура нижче — стан Stage 5.6; фасад і адаптер до чужого фасаду — §6.
>
> **Чого немає (свідомо):** публічних endpoint, реєстрації, логіну, сесій, `UsersFacade`, UI. `AppModule` **не** імпортує `UsersModule`: інакше активувалась би БД і `DATABASE_URL` став би обов'язковим для старту. API, `/api/health`, `/api/health/ready` (503, обидва `inactive`) і демо стартують без БД, як і раніше. Усе це — Stage 6.

## 1. Структура модуля

```
apps/api/prisma/schema/users.prisma            модель User, @@schema("users")
apps/api/prisma/migrations/20261204000000_users_first_model/   CREATE TABLE users.users (+ унікальний індекс email)
apps/api/src/modules/users/
├─ index.ts                     ПУБЛІЧНИЙ API (B1): поки лише UsersModule; UsersFacade — Stage 6
├─ users.module.ts              локальний composition root: імпортує UsersPersistenceModule; нічого не експортує
├─ domain/user.ts               User, NewUser, UserId, Email (branded) + normalizeEmail; InvalidEmailError,
│                               EmailAlreadyRegisteredError — стабільний `code`, без персональних даних
├─ application/ports/
│  └─ user-repository.port.ts   UserRepository (add, findById, findByEmail) + токен USER_REPOSITORY
├─ infrastructure/
│  ├─ users-persistence.module.ts   явна активація БД (UnitOfWorkModule → DatabaseModule, B5);
│  │                                USER_REPOSITORY → PrismaUserRepository (типізована фабрика — L7)
│  └─ persistence/
│     ├─ prisma-user.repository.ts          адаптер: лише модель `user` (B6), через TransactionalPrisma
│     └─ prisma-user.repository.int.test.ts інтеграційний тест на Testcontainers (поруч з адаптером)
└─ tests/
   ├─ user.test.ts                          домен
   ├─ user-repository.contract.ts           контрактний набір порту — один для всіх адаптерів (L7)
   ├─ in-memory-user.repository.ts          fake-адаптер для unit-тестів use cases (лише тести)
   └─ in-memory-user.repository.test.ts     контракт на in-memory
```

Рішення, які варто повторювати в кожному модулі:

| Що | Як у `users` | Чому |
|---|---|---|
| Прив'язка порту до адаптера | у `infrastructure/<m>-persistence.module.ts`, не в `<m>.module.ts` | імпортувати `platform/database` (і `UnitOfWorkModule`) можна лише з `modules/*/infrastructure` — B5. `<m>.module.ts` збирає Nest-модулі шарів |
| Відповідність порту (L7) | `implements UserRepository` + фабрика з типом результату `UserRepository` | невідповідність ламає typecheck; контрактний набір проганяється для кожного адаптера |
| Транзакції | репозиторій ходить лише через `TransactionalPrisma.client` | усередині `UnitOfWork.run` — транзакція цієї одиниці роботи, поза нею — спільний клієнт; тест доводить rollback |
| Помилки БД → домен | лише конкретне обмеження: `isUniqueConstraintViolation(error, 'users_email_key')` (`platform/database/prisma-errors.ts`) | зайнятий email — доменна помилка; колізія id (баг) лишається як є і не маскується |
| ID | UUIDv7 від застосунку (`crypto.randomUUIDv7()` у Node 26) | ARCHITECTURE §5.5; БД id не генерує |
| Email | `normalizeEmail`: trim + lower-case, ≤ 254 символів, одна `@`; `Email` — branded-тип, інакше в репозиторій не потрапити | одна адреса — один акаунт; справжність адреси — верифікація в Stage 6 |
| Персональні дані | помилки не містять введеного значення; тест на маркер | SECURITY, політика логів #41 |
| Тести | domain / application — у `tests/` (L1–L3 перевіряють шляхи); інтеграційний — поруч з адаптером, `*.int.test.ts` | PROJECT_STRUCTURE §6; `nest build` тести не включає (`tsconfig.build.json`) |

### Як додати новий модуль `<m>`

1. `prisma/schema/<m>.prisma` — моделі з `@@schema("<m>")`, `@@map` / `@map` у snake_case, явні імена обмежень, на які спирається код. Схема `<m>` уже є в `base.prisma` і першій міграції.
2. Міграція: `prisma migrate diff --from-schema <попередня схема> --to-schema prisma/schema --script` (або `prisma migrate dev` на власній локальній БД) → `prisma/migrations/<timestamp>_<m>_<що>/migration.sql`. Лише expand (нові таблиці / колонки / індекси); drift перевіряє CI.
3. `domain/` → `application/ports/<name>.port.ts` (інтерфейс + `Symbol`-токен) → `infrastructure/persistence/prisma-<name>.repository.ts` → `infrastructure/<m>-persistence.module.ts` → `<m>.module.ts` → `index.ts`.
4. Контрактний набір порту в `tests/`, in-memory адаптер, інтеграційний тест адаптера на `startPostgres()`.
5. Залежність від іншого модуля — лише ребро графа ARCHITECTURE §5.3 (B3, `BE_MODULE_DEPS` у `.dependency-cruiser.cjs`) і лише через його `index.ts` (B1).
6. Імпорт `<M>Module` в `AppModule` — лише коли модуль має бути активним у застосунку (і тоді старт вимагає `DATABASE_URL`).

## 2. Перевірки, що з'явились із першим модулем

| Правило | Перевірка | Фікстури |
|---|---|---|
| **B6** — модуль звертається лише до моделей своєї схеми | `scripts/check-prisma-boundaries.mjs` (у `npm run check:arch`) на **справжній** `apps/api/prisma/schema` і `apps/api/src` | `scripts/tests/fixtures/prisma-boundaries/` (позитивні `allowed-*`, негативні `to-*`, зламані файли схеми), `scripts/tests/prisma-boundaries.test.mjs` |
| **L5** — application ↛ npm, крім `@nestjs/common` і `@riftroom/contracts` | dependency-cruiser `api-application-npm-allowlist` (також Node built-ins) | `scripts/tests/fixtures/api-arch/.../rooms/application/{allowed-nest-and-contracts,to-node-builtin,to-zod}.ts` |
| **L5** (імена) — з `@nestjs/common` лише `Injectable`, `Inject` | oxlint `no-restricted-imports` (`allowImportNames`) в `apps/api/.oxlintrc.json` | `scripts/tests/fixtures/api-oxlint/`, `scripts/tests/api-oxlint-rules.test.mjs` (справжній oxlint зі справжнім конфігом) |
| **B3** — залежності між модулями лише за графом §5.3 | dependency-cruiser `api-module-allowlist-<m>`, `api-unknown-module` | `.../api-arch/.../{rooms/infrastructure/modules/allowed-to-users,users/infrastructure/to-rooms,music/infrastructure/to-social,reports/infrastructure/to-users}.ts` |
| **L7** (BE) | typecheck фабрики порту + контрактний набір для in-memory і Prisma | `tests/user-repository.contract.ts` |

**Що бачить B6.** Код розбирається компілятором TypeScript (коментарі ігноруються, згенерований клієнт не сканується):

- виклик делегата моделі: `prisma.user.findMany(…)`, `tx['user'].create(…)`;
- типи клієнта: `Prisma.UserWhereInput`, `$UserPayload`, `AggregateUser`, імпорт `User` / `UserModel` зі згенерованого клієнта (найдовша назва моделі виграє: `UserProfileWhereInput` — це `UserProfile`, не `User`);
- згенерований файл моделі `…/generated/prisma/models/User.js`;
- сирий SQL, що називає схему іншого модуля: `FROM chat.messages`, `JOIN "rooms"."rooms"` (таблиця модуля завжди в його схемі, тож без імені схеми чужої таблиці не досягти).
- (з Stage 6.2) ім'я relation-поля міжмодульного FK (`fk_*`, напр. `Session.fk_user`, `User.fk_auth_sessions`) — ідентифікатор чи рядок у будь-якому модулі: `include` / `select` / `where` / `_count` / nested write без нього неможливі. У схемі такий relation дозволено лише на довідкову сутність, без каскадного видалення ([USERS_AUTH_FOUNDATION.md §3](USERS_AUTH_FOUNDATION.md#3-модель-даних-і-міграції)).

Код поза `modules/` (`platform/`, `shared/`, старт) не має звертатися до жодної моделі. Схема: у `base.prisma` — лише generator і datasource; кожен інший файл названо за схемою з `schemas = [...]`; кожна модель / enum / view має `@@schema` свого файлу; назва — один раз. **Межі:** делегат, отриманий деструктуризацією чи динамічним ключем, і SQL, складений з окремих рядків, не розпізнаються — це залишається на review.

## 3. Інтеграційні тести на Testcontainers (Stage 5.5)

`apps/api/test/containers/preset.ts`:

| Функція | Що робить |
|---|---|
| `startPostgres({ migrate = true })` | новий PostgreSQL 18 з **того самого образу й digest**, що `compose.dev.yml`; дані на tmpfs (Docker-том не створюється); випадковий пароль на запуск; healthcheck `pg_isready` по TCP; за замовчуванням — `prisma migrate deploy` усіх міграцій **з нуля**. Повертає `{ url, host, port, stop() }` |
| `migrateDeploy(database)` | `prisma migrate deploy` лише для цього контейнера: `DATABASE_URL` підставляється, не успадковується; у тексті помилки пароль і URL замінено на `<redacted>` |
| `startRedis()` | новий Redis з образу `compose.dev.yml` і тією ж командою (AOF, `noeviction`), дані на tmpfs |

Гарантії:

- **Ізоляція.** Лише URL, які збудував пресет. `vitest.containers.config.ts` видаляє `DATABASE_URL` і `REDIS_URL` з оточення до старту воркерів; у CI вони навмисно вказують «в нікуди» — будь-яке використання зламало б прогін. Тест перевіряє, що `DATABASE_URL` у процесі тестів відсутній.
- **Прибирання.** `stop()` видаляє контейнер (з томами, яких і так немає), ідемпотентний; кожен файл викликає його в `afterAll` у `finally` після закриття Nest і клієнтів. Невдалий старт / міграція зупиняє свій контейнер до rethrow. Якщо процес тестів упав — контейнери сесії прибирає reaper Testcontainers (Ryuk). CI після прогону перевіряє: жодного контейнера з міткою `org.testcontainers=true` / `org.riftroom.test=containers` і той самий список томів, що до прогону.
- **Відповідність dev-середовищу.** Unit-тест `apps/api/test/containers-preset.test.ts` (звичайний CI, без Docker) падає, якщо образи чи команда Redis у пресеті й `compose.dev.yml` розійдуться.

Тести (`*.int.test.ts`, лише `vitest.containers.config.ts`; звичайний `npm run test` їх виключає):

| Файл | Що доводить |
|---|---|
| `src/modules/users/infrastructure/persistence/prisma-user.repository.int.test.ts` | контрактний набір `UserRepository` на справжньому PostgreSQL; рядок у `users.users` (канонічний email, `timestamptz`); участь в `UnitOfWork` (rollback не лишає користувача, commit видно іншому з'єднанню); гонка за один email — рівно один користувач і `EmailAlreadyRegisteredError`; колізія id — не `EmailAlreadyRegisteredError`; лише URL контейнера |
| `test/containers/postgres-preset.int.test.ts` | PostgreSQL 18; кожна міграція з `prisma/migrations` застосована з нуля один раз; повторний deploy нічого не застосовує; схеми модулів є, єдина таблиця — `users.users`; БД порожня |
| `test/containers/redis-preset.int.test.ts` | Redis порожній, `noeviction` + AOF; Nest-керований `RedisService`: PING, readiness-проба, ключ лише з TTL |

**Вимоги до Redis (звірка).** ROADMAP §4 для Stage 5 вимагає Testcontainers для PostgreSQL **і** Redis. Модулю `users` Redis не потрібен, тому інтеграційний тест репозиторію використовує лише PostgreSQL; Redis-частина пресету готова для першого модуля з Redis і перевірена власним тестом. Окремих Redis-вимог `users` не додає; A-5 (Redis чи Valkey) лишається відкритим — пресет, як і compose, бере dev-дефолт Redis 8.12.0.

### Запуск

Потрібен Docker-сумісний runtime (Docker Desktop, Colima, Podman з Docker API…). Контейнери тимчасові й видаляються після прогону:

~~~bash
npm run test:containers
~~~

Збирає `@riftroom/contracts`, генерує Prisma Client і запускає `vitest.containers.config.ts`. Перший запуск завантажує образи. Свідомо **не через Turbo-задачу**: Testcontainers читає налаштування Docker з оточення (`DOCKER_HOST`, `TESTCONTAINERS_*`), а суворий режим Turbo їх відфільтрував би; `DATABASE_URL` / `REDIS_URL` і так видаляються.

CI: job «Integration tests (Testcontainers — PostgreSQL 18, Redis 8)» у `.github/workflows/database.yml` на GitHub-hosted Linux. На Mac розробника Docker для цього етапу не запускався: контейнерні тести виконуються в CI.

## 4. Залежності

| Пакет | Версія | Рішення |
|---|---|---|
| `testcontainers` | **12.2.2** (точний пін, `devDependencies` `@riftroom/api`) | версія з TECH_STACK §5; `engines` `>= 22.22` ✓. Лише `GenericContainer` — модулі `@testcontainers/*` не потрібні |
| `ssh2` 1.17.0, `cpu-features` 0.0.10 (транзитивно) | install-скрипти | **заборонено** (`allowScripts: false`): лише спроба зібрати опційні нативні прискорення через node-gyp; без них `ssh2` працює на JS, а SSH-доступ до Docker нам не потрібен |
| `protobufjs` 7.6.6 (транзитивно, через `dockerode`) | `postinstall` | **заборонено**: скрипт лише друкує попередження про схему версій |
| `glob` (транзитивно, `archiver-utils` → `^10`) | override **14.0.7** | `glob` 10 / `minimatch` 9 мають ті самі moderate-advisories, що вже закривав override Storybook (GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4); 14.0.7 — перша гілка, де виправлено обидва (`minimatch` 11.0.9). `archiver-utils` використовує лише `glob.sync`, присутній у 14. `npm audit` (повний і `--omit=dev`) — 0 |

## 5. Далі (не в цьому PR)

Stage 6: `UsersFacade` (`create`, `getById`, `getPublicProfiles`, `getPrivacy`), профіль і приватність, `auth` → `users` (перше ребро B3 у коді — тоді ж B2), імпорт модулів в `AppModule` і `DATABASE_URL` як вимога старту. **Stage 6.1–6.2 зроблено все, крім імпорту в `AppModule`** — §6.

## 6. Фасад і залежність від іншого модуля (Stage 6.1–6.2)

| Що | Як | Чому |
|---|---|---|
| Фасад | `application/facade/<m>.facade.ts` — інтерфейс + `Symbol`-токен; `<m>-facade.service.ts` — реалізація; `<m>.module.ts` експортує лише токен (типізована фабрика — L7) | інші модулі бачать інтерфейс, не клас і не Prisma |
| Проєкції | власні readonly-типи, зібрані поле за полем; публічна (`PublicProfile`) — окремий тип без приватних полів; тест на точний набір ключів | spread рядка БД рано чи пізно винесе нове приватне поле |
| Чужий фасад | порт у своєму `application/ports/` (`auth`: `UserDirectory`) + адаптер у `infrastructure/modules/` над `USERS_FACADE` + Nest-модуль, що імпортує `UsersModule` | B2: `index.ts` іншого модуля — лише з `infrastructure/**` і `<m>.module.ts`; application — лише `import type` |
| Зв'язок даних | FK лише на довідкову сутність (`users.users`, `music.tracks`) — через Prisma-relation з полями `fk_*` (`onDelete: Restrict`), яких не називає жоден код; у коді — лише скаляр `userId`. Інші зв'язки — ідентифікатор без FK | B6: relation відкриває навігацію в чужі таблиці |

