# Stage 6.1–6.2 — акаунти, профілі, credentials і сесії (backend-фундамент)

> **Статус:** реалізовано в `feat/mvp-auth-foundation`, очікує review.
> Пов'язані: [ROADMAP Stage 6](../ROADMAP.md#stage-6--auth--users-end-to-end), [PRODUCT P-6](../PRODUCT.md#9-відкриті-продуктові-питання), [ARCHITECTURE §5.5](../ARCHITECTURE.md#55-дані), [SECURITY §2](../SECURITY.md#2-модель-сесій), [TECH_STACK](../TECH_STACK.md), шаблон модуля — [API_MODULE_TEMPLATE.md](API_MODULE_TEMPLATE.md).

## 1. Що зроблено і чого немає

**Є (лише backend, внутрішньо):**

- `users` (6.1): акаунт (роль, статус, верифікація email), публічний профіль (handle, display name), налаштування приватності; `UsersFacade` для інших модулів.
- `auth` (6.2): пароль як хеш Argon2id, серверні сесії (opaque-токен у cookie, у БД — лише SHA-256), кеш сесій у Redis з узгодженим відкликанням і спливанням; `AuthFacade` (= `SessionValidator` + масове відкликання).
- `platform/http/session`: `SessionGuard`, `@CurrentUser()`, читання й формування cookie; порт `SessionValidator` у `shared/`.

**Немає (Stage 6.3+):** публічних endpoint-ів реєстрації, входу, виходу, відновлення пароля, листів і верифікації email, rate limits, списку сесій, змін фронтенду (web і далі працює на демо-адаптерах). `AppModule` не імпортує ні `UsersModule`, ні `AuthModule`: API стартує без `DATABASE_URL` / `REDIS_URL`, `/api/health` — 200, `/api/health/ready` — 503 з `inactive`, як і до цього PR.

## 2. P-6: політика handle для MVP

Рішення для MVP (PRODUCT P-6 — «латиниця лише чи також кирилиця»): **handle — лише латиниця ASCII; ім'я будь-якою мовою — у display name.**

| Правило | Значення |
|---|---|
| Символи | `a–z`, `0–9`, `_`; починається з літери; `_` лише одинарний і між літерами / цифрами (`^[a-z][a-z0-9]*(_[a-z0-9]+)*$`) |
| Довжина | 3–30 символів |
| Нормалізація | пробіли по краях відкидаються, ASCII-літери переводяться в нижній регістр. **Більше нічого не згортається й не транслітерується** |
| Не-ASCII | кирилиця, латиниця з діакритикою, повноширинні `Ａ`, знак Кельвіна, «двійники» — **відхиляються** (`USERS_INVALID_HANDLE`), а не перетворюються. Перевірка ASCII — до `toLowerCase()`, бо той перетворює деякі не-ASCII символи на ASCII |
| Унікальність | `Anna_K` і `anna_k` — один handle. У БД зберігається лише канонічна форма: CHECK `profiles_handle_canonical` повторює правило, тому звичайний унікальний індекс `profiles_handle_key` = унікальність без урахування регістру, і обійти нормалізацію записом в обхід домену неможливо. Зайнятий handle → `USERS_HANDLE_TAKEN` (лише за цим індексом; гонка двох реєстрацій перевірена) |
| Зарезервовані | короткий список, що читається як сервіс або збігається з маршрутами: `admin`, `api`, `auth`, `login`, `me`, `profile`, `riftroom`, `settings`, `support`, `system` … (`RESERVED_HANDLES` у `modules/users/domain/profile.ts`). Це захист від імперсонації, а не фільтр слів |

**Чому так:** однозначна канонічна форма без Unicode-confusables (кирилична «а» ≠ латинська «a» візуально не розрізняються), простий пошук і URL `/profile/:handle`, ніяких таблиць транслітерації. Українська мова користувача повністю підтримана в display name.

**Display name:** будь-який алфавіт і емодзі; Unicode **NFC** (`й` одним символом і `и` + комбінована бреве — одне ім'я); пробільні послідовності (зокрема NBSP, U+2028 / U+2029, BOM — JS `\s`) згортаються в один пробіл, краї обрізаються; 2–40 code points (ті самі межі, що у веб-формі `apps/web` auth); заборонені керівні (Cc), форматні (Cf: bidi-override, zero-width…) — крім ZWJ в емодзі-послідовностях, — приватні й непризначені code points. Не унікальне. CHECK `profiles_display_name_valid` у БД гарантує довжину, NFC і відсутність крайніх пробілів.

**Розширення пізніше** (не в цьому PR): кириличний handle можливий лише як окреме рішення власника з політикою confusables (UTS #39) — поточна канонічна форма цьому не заважає.

## 3. Модель даних і міграції

Лише **expand**: нові стовпці мають `DEFAULT` або nullable, нові таблиці — опціональні на користувача. Наявні рядки не змінюються.

| Міграція | Що |
|---|---|
| `20261204100000_users_account_profile` | enum-и `users.user_role`, `user_status`, `message_policy`, `invite_policy`, `presence_visibility`; `users.users` + `role` (default `user`), `status` (default `active`), `email_verified_at` (null); `users.profiles` (`user_id` PK/FK, `handle` UNIQUE, `display_name`, `created_at`, `updated_at`; CHECK-и §2); `users.privacy` (`user_id` PK/FK, три політики, default `friends`) |
| `20261204110000_auth_credentials_sessions` | `auth.credentials` (`user_id` PK + FK → `users.users`, `password_hash`, CHECK `$argon2id$`); `auth.sessions` (`id` UUIDv7, `user_id` + індекс + FK → `users.users` (обидва FK `RESTRICT`), `token_hash` UNIQUE з CHECK «64 hex», `created_at`, `last_seen_at`, `expires_at`, `revoked_at`, `ip inet`, `user_agent` ≤ 512) |

**Користувачі зі Stage 5** отримують роль `user`, статус `active`, неверифікований email і **жодного профілю**: публічне ім'я нікому не вигадується, його обере сам користувач (потік — Stage 6.3+). Рядка `users.privacy` в них теж немає: його відсутність означає безпечні значення за замовчуванням (SECURITY §1.5 — все «друзі»), той самий `DEFAULT_PRIVACY`, що й дефолти стовпців. Нові акаунти (`UsersFacade.create`) створюються однією транзакцією разом із профілем і рядком приватності.

**Перевірено** (`users-migration.int.test.ts`, PostgreSQL 18 у CI): міграції до `20261204000000_users_first_model` → два користувачі Stage 5 → решта міграцій: рядки й `created_at` без змін, нові стовпці з дефолтами, профілів і приватності немає, фасад повертає `profile: null` і дефолтну приватність, новий акаунт створюється поруч. Чиста установка — `migrate deploy` з нуля в кожному int-тесті та в `database.yml` (4 міграції, 5 таблиць, без drift).

### Зовнішні ключі `auth.* → users.users` (рішення власника на review #56)

Власник обрав перевірку в PostgreSQL: `auth.credentials.user_id` і `auth.sessions.user_id` — **справжні FK** на `users.users(id)` (ARCHITECTURE §5.5: FK між схемами — лише на довідкові сутності), `credentials_user_id_fkey` і `sessions_user_id_fkey`, **`ON DELETE RESTRICT ON UPDATE RESTRICT`** — без каскаду: PostgreSQL не приймає пароль чи сесію неіснуючого акаунта й не дає видалити (чи змінити id) акаунт, у якого вони ще є, тож сиріт не буває. Видалення акаунта (з анонімізацією) — пізніший етап; воно спершу завершить сесії й прибере пароль через `auth`. Застосунок, як і раніше, перевіряє акаунт через `UsersFacade` до запису — FK лише гарантує це на рівні БД.

**Чому з Prisma relation, а не лише SQL-міграцією.** Перевірено `prisma migrate diff` між схемою з relation і без неї: Prisma моделює FK і без relation побачила б `DROP CONSTRAINT credentials_user_id_fkey` / `sessions_user_id_fkey` (exit 2) — FK, доданий лише в SQL, ламав би обов'язкову перевірку drift у `database.yml` (`migrate diff --from-config-datasource --to-schema --exit-code`). Приховувати розбіжність чи послаблювати workflow не можна, тому FK описано в схемі: `Credential.fk_user`, `Session.fk_user` → `User`, і зворотні поля, яких вимагає Prisma, `User.fk_auth_credential`, `User.fk_auth_sessions`. SQL у міграції — рівно те, що згенерувала Prisma для цієї схеми (`No difference detected` між схемою й еталоном). Таблиці нові й порожні, тож FK додано в ту саму (ще не злиту) міграцію `20261204110000_auth_credentials_sessions`.

**Ізоляція relation-полів (B6).** Relation відкриває навігацію (`include`, `select`, `where … some`, `_count`, nested `connect` / `create`) у таблиці іншого модуля в обох напрямках. Тому `scripts/check-prisma-boundaries.mjs` тепер:

- у схемі: relation між моделями різних модулів дозволено лише як FK на довідкову сутність (`User`, `Track`): поле з `fields:` указує на неї, зворотне поле — лише на ній; `onDelete` записано явно й лише `Restrict` / `NoAction`; обидва поля названо `fk_*`, а префікс `fk_` зарезервовано саме для них;
- у коді (`apps/api/src`, будь-який модуль, включно з власником поля, і код поза модулями): будь-який ідентифікатор чи рядок з ім'ям такого поля — порушення («foreign key only, use the plain id»). Код працює лише зі скаляром `userId`.

Доведено фікстурами (`scripts/tests/fixtures/prisma-boundaries/`: include, select, nested write, обчислюваний ключ, фільтр, `_count`, доступ до властивості, деструктуризація; порушення правил схеми) і на справжній схемі: `to-real-fk-*` з `fk_user` (auth) і `fk_auth_sessions` / `fk_auth_credential` (users) відхиляються. Межі методу ті самі, що й у B6 загалом: ключ, складений з окремих рядків, не виявляється.

## 4. `UsersFacade`

Експорт `modules/users/index.ts`: `UsersModule`, `USERS_FACADE`, типи фасаду, доменні помилки. Жодних Prisma-типів: фасад повертає власні readonly-проєкції, зібрані поле за полем (не spread рядка БД).

| Метод | Повертає | Для кого |
|---|---|---|
| `create({ email, handle, displayName })` | `UserAccount` | майбутня реєстрація (6.3) |
| `getById(id)` | `UserAccount \| null` — email, роль, статус, `emailVerified`, `createdAt`, профіль | довірені модулі (`auth`) |
| `getPublicProfiles(ids)` | `PublicProfile[]` — **лише** `id`, `handle`, `displayName`; без дублікатів, у порядку запиту; користувачі без профілю пропускаються; ≤ 100 id (`TooManyProfilesRequestedError`) | усі модулі, що показують людей |
| `getPrivacy(id)` | `PrivacySettings \| null` (дефолти, якщо рядка немає) | `social`, `chat`, `rooms` |

Ізоляцію приватних полів перевіряють unit-тести (точний набір ключів `PublicProfile`) і `users-constraints.int.test.ts` (`findProfiles` вибирає з БД лише публічні стовпці).

## 5. Credentials (Argon2id)

- Пакет **`@node-rs/argon2` 2.2.2** (точний пін) — §7.
- Параметри — мінімум OWASP: **m = 19 MiB (19456 KiB), t = 2, p = 1**, хеш 32 байти, PHC-рядок `$argon2id$v=19$m=19456,t=2,p=1$…`. `needsRehash` порівнює параметри збереженого хешу з поточними — після підвищення пароль перехешовується при наступній успішній перевірці.
- Пароль: Unicode **NFKC**, 10–128 code points (SECURITY §2); порожній / лише пробіли — помилка. Перевірка за списком поширених паролів — разом із реєстрацією (6.3, S-3).
- `verifyPassword` для користувача без пароля перевіряє фіктивний хеш з тими самими параметрами — час відповіді не видає, чи існує акаунт. Пошкоджений хеш → `false`, а не виняток.
- `setPassword` — лише для існуючого користувача (`UnknownUserError`).

## 6. Сесії

| Аспект | Реалізація |
|---|---|
| Токен | 32 байти CSPRNG, base64url (43 символи), opaque. У БД і в Redis — лише SHA-256 hex; токен повертається один раз з `start()` |
| Cookie | `__Host-rr_session`: `HttpOnly; Secure; SameSite=Lax; Path=/`, `Expires` = кінець сесії. `RIFTROOM_SESSION_COOKIE_SECURE=false` → `rr_session` без `Secure` лише для http://localhost; з `NODE_ENV=production` — помилка конфігурації. Дубльований cookie або недопустимі символи → немає сесії |
| Термін | sliding 30 днів від `last_seen_at`, абсолютний — 90 днів від `created_at` (S-1). `last_seen_at` пишеться не частіше разу на 10 хв |
| Старт | лише для користувача зі статусом `active` (через `UsersFacade`); IP — валідна адреса або null, User-Agent ≤ 512 |
| Кеш | Redis `session:{hash}`, JSON `{ v, s, u, l, e }` (id, user, last_seen, expires — без токена), TTL = min(5 хв, залишок сесії) |
| Перевірка | `SessionGuard` → `SessionValidator.validate(token)`; немає / невалідна / прострочена / відкликана → 401 `UNAUTHENTICATED`; відповідь неможливо визначити → 503. Handler отримує через `@CurrentUser()` лише `{ userId, sessionId }` |

**Протокол кешу — чому прострочена чи відкликана сесія не проходить ніколи:**

1. **Спливання** вирішується при кожній перевірці з часів, що лежать у самому записі кешу (ті самі правила `domain/session.ts`, що й для рядка БД), а TTL запису не переживає сесію. Застарілий запис кешу з минулим idle-строком відхиляється, навіть якщо Redis його ще тримає.
2. **Відкликання** спершу пише в Redis позначки `revoked` для всіх зачеплених сесій (одна `MULTI`, TTL 5 хв), і лише потім `revoked_at` у БД. Якщо Redis недоступний — відкликання **падає й нічого не відкликає** (fail closed): ніколи не буває стану «відкликано в БД, але живе в кеші».
3. **Заповнення кешу** — лише `SET … NX` (не перезаписує позначку відкликання) і лише якщо від читання БД минуло < 2 с; «завислий» валідатор не покладе в кеш застарілий рядок після того, як позначка спливла.
4. **Redis недоступний** при перевірці → читаємо PostgreSQL і не кешуємо. **PostgreSQL недоступний** (і в кеші нічого немає) → помилка → 503, сесія не приймається. Вже закешована сесія доступна до кінця TTL (≤ 5 хв) — у межах SECURITY §2.
5. **Призупинення** користувача не перевіряється при кожному запиті: призупинення / зміна пароля викликає `revokeUserSessions` (6.5 і модерація підключать це до своїх потоків).

## 7. Вибір `@node-rs/argon2` 2.2.2 і його перевірка

| Перевірка | Результат |
|---|---|
| Install-скрипти | немає ні в основному пакеті, ні в 13 платформних `@node-rs/argon2-<platform>` (optional-залежності). `allowScripts` не змінено; `argon2` (з `node-gyp`-скриптом) не використовується |
| Залежності / ліцензія / походження | runtime-залежностей немає; MIT; SLSA provenance на npm для всіх пакетів |
| npm 12 строга політика | `npm install --save-exact` і чистий `npm ci` з `strict-allow-scripts`, `install-strategy=linked`, `allow-git=none`, `allow-remote=none` — успішно; `npm audit` — 0 вразливостей. Усі платформні пакети записані в `package-lock.json` |
| macOS arm64 (Node 26.13.1) | реальні hash / verify / `needsRehash`, ≈ 13 мс на хеш |
| Linux x64 glibc (GitHub Actions, Node 26.13.1) | ті самі unit-тести (`argon2id-password-hasher.test.ts`) і int-тести з PostgreSQL |
| **Linux musl (Alpine)** | **не перевірено.** Пакет `linux-x64-musl` / `linux-arm64-musl` є в lockfile, але реальний hash / verify на musl не запускався. Перевірити разом із Docker-образом (Stage 14); якщо образ буде на glibc (`node:*-slim`), musl неактуальний |
| Особливість | рядок перевірки версії в завантажувачі пакета — `2.1.0`; він застосовується лише зі змінною `NAPI_RS_ENFORCE_VERSION_CHECK`, яку ми не встановлюємо. `Algorithm` — `const enum`: з `verbatimModuleSyntax` використовується числове значення `2` (Argon2id) |

## 8. Архітектурні межі

- **B2** тепер перевіряється: `index.ts` іншого модуля імпортується лише з `infrastructure/**` (адаптер `users-directory.adapter.ts` — порт `UserDirectory` модуля `auth` поверх `UsersFacade`) і з `<m>.module.ts`; з `application/` — лише як тип. Фікстури порушень і дозволених імпортів — `scripts/tests/fixtures/api-arch/apps/api/src/modules/rooms/`.
- **B6:** `auth` бачить лише `Credential`, `Session`; `users` — `User`, `Profile`, `Privacy` (`check-prisma-boundaries` на справжній схемі). Relation-поля FK між модулями (`fk_*`) не може назвати жоден код — §3.
- **B7 / B5:** Redis і Prisma — лише з `modules/auth/infrastructure`; application знає тільки порти (`SessionCache`, `SessionRepository`, `PasswordHasher`, …).
- Спільний кернел: `shared/clock.ts`, `shared/id-generator.ts`, `shared/session-validator.ts`; реалізації — `platform/runtime` (UUIDv7, системний годинник).

## 9. Тести

| Рівень | Файли |
|---|---|
| Unit (`npm test`) | `users/tests/{profile,users-facade}.test.ts`, `auth/tests/{password,session-rules,sessions.service,credentials.service,argon2id-password-hasher,crypto-session-tokens,in-memory-adapters}.test.ts`, `apps/api/test/{session-cookie,session-guard.http}.test.ts` |
| Контрактні набори портів | `users/tests/user-repository.contract.ts`; `auth/tests/{credential-repository,session-repository,session-cache}.contract.ts` — проганяються і для in-memory фейків, і для Prisma / Redis адаптерів |
| Інтеграційні, PostgreSQL 18 + Redis 8 у Testcontainers (`npm run test:containers`, лише CI) | `users/.../prisma-user.repository.int.test.ts`, `users-constraints.int.test.ts` (регістр handle, гонка, CHECK-и з позитивним контролем, Unicode, публічна проєкція), `users-migration.int.test.ts` (оновлення з даними Stage 5), `auth/infrastructure/auth.int.test.ts` (контракти, Argon2id, сесії через `SessionGuard`, лише хеші в БД і Redis, TTL ≤ 300, спливання з застарілим кешем, абсолютні 90 днів, відкликання й позначки, Redis і PostgreSQL недоступні). Контейнери прибираються в `afterAll`, CI перевіряє, що нічого не лишилось |
| Інтеграційні — FK на рівні БД (поза модулями, бо SQL називає обидві схеми — B6) | `apps/api/test/containers/auth-users-foreign-keys.int.test.ts` на двох базах — **чиста установка** й **оновлення з даними Stage 5**: визначення FK (`RESTRICT`), відмова для неіснуючого акаунта в обох таблицях (`23503` з назвою обмеження — з діагностики PostgreSQL, `test/containers/sql-verdict.ts`, без наслідків), прийом валідних рядків, заборона видалити / змінити id акаунта з паролем або сесією (`23001` restrict_violation), видалення акаунта без них, жодних сиріт; акаунти Stage 5 збережені й отримують пароль і сесії. У `auth.int.test.ts` — те саме через адаптери модуля та фінальна перевірка, що кожен власник пароля / сесії існує (через `UsersFacade`) |
| CI `database.yml` | обидві нові міграції в журналі deploy, 4 міграції, 5 таблиць, два FK `auth → users.users` з `RESTRICT` (каталог `pg_constraint`), повторний deploy, drift (FK описані в схемі — розбіжності немає) |

Локально без Docker: `npm run verify`, `lint`, `typecheck`, `test`, `build`, `check:arch`. Тести з контейнерами — лише в GitHub Actions.
