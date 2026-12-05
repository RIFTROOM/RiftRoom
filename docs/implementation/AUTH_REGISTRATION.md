# Stage 6.3 — реєстрація та верифікація email (AUTH-1, AUTH-2)

Backend реєстрації, підтвердження адреси одноразовим посиланням і повторного надсилання листа. Будується на фундаменті Stage 6.1–6.2 ([USERS_AUTH_FOUNDATION.md](USERS_AUTH_FOUNDATION.md)): `UsersFacade`, credentials (Argon2id), `UnitOfWork`, FK `auth → users`.

**Не входить** (наступні етапи): вхід / вихід і сесія після реєстрації (6.4), відновлення пароля (6.5), список сесій (6.6), web-адаптери й сторінка `/verify-email` (6.7), вибір SMTP-провайдера (A-6).

## 1. Маршрути

Вмикаються лише з `RIFTROOM_AUTH_HTTP=enabled` (§2). Усі — `POST` з `Content-Type: application/json` (інакше **415** `UNSUPPORTED_MEDIA_TYPE`), тіло валідується спільними схемами `@riftroom/contracts` (`packages/contracts/src/auth.ts`, strict: невідоме поле → **400** `BAD_REQUEST`). Кожна відповідь — `Cache-Control: no-store`, без cookie й без даних акаунта. Помилки — `ApiError` `{ error: { code, message } }` з фіксованим текстом на код.

| Маршрут | Тіло | Успіх | Помилки |
|---|---|---|---|
| `POST /api/auth/register` | `{ email, handle, password, displayName? }` | **202** `{ "status": "accepted" }` — **також** коли адреса вже має акаунт | 400 `INVALID_EMAIL` / `INVALID_HANDLE` / `INVALID_DISPLAY_NAME` / `INVALID_PASSWORD` / `PASSWORD_TOO_COMMON`; 409 `HANDLE_TAKEN`; 429 `RATE_LIMITED` + `Retry-After`; 503 `SERVICE_UNAVAILABLE` |
| `POST /api/auth/email/resend` | `{ email }` | **202** `{ "status": "accepted" }` — для невідомої, неверифікованої, верифікованої чи заблокованої адреси однаково | 400 `INVALID_EMAIL` (лише формат); 429; 503 |
| `POST /api/auth/email/verify` | `{ token }` | **200** `{ "status": "verified" }` — також повторно з уже використаним токеном | 400 `INVALID_VERIFICATION_TOKEN` (невідомий, прострочений, замінений, не тієї форми); 429; 503 |

- `displayName` необов'язкове (AUTH-1 вимагає email, handle, пароль): без нього display name = handle.
- Посилання в листі: `<RIFTROOM_PUBLIC_WEB_ORIGIN>/verify-email#token=<token>` (`VERIFY_EMAIL_PAGE` у contracts). Токен — у **фрагменті**: браузер не надсилає його жодному серверу (немає в access-логах і `Referer`). Відкриття посилання (GET) **нічого не змінює** — сторінка web (Stage 6.7) надсилає токен на `POST /api/auth/email/verify`; GET-маршруту верифікації в API немає (404).
- Сесія під час реєстрації **не створюється** (див. §9, конфлікт 1).

## 2. Конфігурація

| Змінна | Коли читається | Значення |
|---|---|---|
| `RIFTROOM_AUTH_HTTP` | завжди (`loadApiConfig`) | `enabled` \| `disabled`; порожнє / не задане = `disabled`. Інше значення → старт зупиняється з `ApiConfigError` |
| `DATABASE_URL`, `REDIS_URL` | лише з `enabled` | як у Stage 5 |
| `RIFTROOM_SMTP_URL` | лише з `enabled` (`platform/config/mail-config.ts`) | `smtp://<loopback>:<port>` — тільки `127.0.0.1`, `localhost`, `[::1]`, без облікових даних, шляху й TLS. **Зовнішній SMTP відхиляється** до рішення A-6 |
| `RIFTROOM_MAIL_FROM` | лише з `enabled` | `addr@domain` або `Name <addr@domain>`; без переносів рядка, лапок, ком, кількох адрес |
| `RIFTROOM_PUBLIC_WEB_ORIGIN` | лише з `enabled` | точний origin web-застосунку без шляху; `https://…`, `http://` — лише для loopback |

- **Безпечний opt-in.** За замовчуванням (`disabled`) `AppModule.forRoot` не імпортує `AuthHttpModule`: не створюються ні Prisma, ні Redis, ні пошта; API, `/api/health`, readiness (`inactive`) і демо-старт — як до Stage 6.3. Перевіряється тестом `api-without-database.http.test.ts` і кроком `database.yml` зі справжнім процесом.
- `enabled` без налаштувань — **fail fast**: старт зупиняється з `ApiConfigError`, яка називає ключі, але не значення: `main.ts` пише один запис `api.config_invalid` (`problems: [{ key, requirement }]`) і завершує процес з кодом 1, порт не відкривається (`platform/observability/startup-failure.ts`; інші помилки старту — фіксований `api.start_failed` без тексту помилки). Перевіряє крок `database.yml` на справжньому процесі.
- Значення жодної змінної не логуються.

Локально (лише синтетична пошта в Mailpit з `infrastructure/docker/compose.dev.yml`; Docker на цьому Mac не використовується — справжні контейнери лише в CI):

```
RIFTROOM_AUTH_HTTP=enabled
DATABASE_URL=postgresql://riftroom:<пароль з compose.dev.yml>@127.0.0.1:5432/riftroom
REDIS_URL=redis://127.0.0.1:6379
RIFTROOM_SMTP_URL=smtp://127.0.0.1:1025
RIFTROOM_MAIL_FROM=RiftRoom <no-reply@riftroom.test>
RIFTROOM_PUBLIC_WEB_ORIGIN=http://localhost:5173
```

## 3. Реєстрація (AUTH-1)

`RegistrationService.register` (application, лише порти):

1. ліміт за IP → 2. канонічні поля через `UsersFacade.normalizeNewAccount` (email, handle, display name) → 3. пароль: політика Stage 6.2 (10–128 символів після NFKC) + перевірка на поширеність (§5) → 4. ліміт за канонічним email → 5. handle вільний? (інакше **409**) → 6. Argon2id-хеш **до** транзакції → 7. **одна транзакція** `UnitOfWork.run`: акаунт + профіль + приватність (`users`), credential, токен верифікації (`auth.email_tokens`) → 8. після коміту лист передається в чергу відправлення → 202.

**Нейтральність.** Відповідь не залежить від того, чи має адреса акаунт: зайнята адреса (також виявлена лише в транзакції — конкурентний запит), повторний запит, недоступний SMTP — усе дає той самий 202 байт у байт. Для зайнятої адреси нічого не зберігається й **лист не надсилається**; хеш пароля все одно обчислюється — час відповіді не відрізняє нову адресу від зайнятої. Відрізнятися можуть лише відповіді, що залежать від самого вводу: невалідне поле, поширений пароль, зайнятий handle (handle публічні), вичерпаний ліміт, збій сховища.

**Resend і верифікація.** Перший пошук акаунта в resend лише заощаджує транзакцію. Право на нове посилання (активний і ще не підтверджений) перевіряється **ще раз у транзакції, після блокування акаунта** (§4), через `UsersFacade` (`findById`, READ COMMITTED — новий оператор бачить усе, закомічене до надання блокування). Якщо адресу щойно підтвердили (або акаунт призупинили) — токен не видається, лист не надсилається, відповідь та сама 202. Верифікація, що стояла в черзі після resend, отримує вже замінений токен → 400.

**Атомарність.** Акаунт, credential і токен — усі або жодного (unique-конфлікт → відкат усієї транзакції). SMTP не тримає транзакцію: відправлення починається після коміту, у фоні (§7). Збій пошти не відкочує акаунт і не змінює відповідь; акаунт лишається неверифікованим і отримує нове посилання через resend.

## 4. Токени верифікації

| Властивість | Реалізація |
|---|---|
| Секрет | 256 біт з CSPRNG (`randomBytes(32)`, base64url, 43 символи) — той самий генератор, що й для сесій, під окремим токеном порту `EMAIL_TOKENS` |
| Зберігання | лише SHA-256 (hex) у `auth.email_tokens.token_hash`; CHECK `^[0-9a-f]{64}$` не дає записати сам токен |
| Строк | 24 год від видачі (`expires_at = created_at + 24h`, CHECK `expires_at > created_at`) |
| Новіший інвалідує старий | `issue`: блокування акаунта (нижче) → момент видачі → усі живі токени користувача отримують `superseded_at` = цей момент → вставка нового. Конкурентні resend серіалізуються: лишається рівно один живий токен |
| Атомарне погашення | власник токена за хешем → те саме блокування акаунта → один `UPDATE … SET used_at = <момент> WHERE token_hash = … AND used_at IS NULL AND superseded_at IS NULL AND expires_at > <момент> RETURNING user_id, used_at`; у тій самій транзакції — `users.email_verified_at` = той самий `used_at` (`UPDATE … WHERE email_verified_at IS NULL`, перший час зберігається) |
| Ідемпотентність / конкурентність | конкурентний запит чекає блокування, перевіряє умови заново й бачить `used_at` → `already-used` → 200 без змін. Використаний токен лишається «використаним» і після строку дії |
| Блокування й порядок | одне транзакційне advisory-блокування на (purpose, user): `pg_advisory_xact_lock(hashtextextended('auth.email_tokens:<purpose>:<user>', 0))`, його беруть **і** видача, **і** погашення, **і** resend (до повторної перевірки). Порядок: це блокування → рядки `auth.email_tokens` → рядок `users.users`. Реєстрація вставляє акаунт до блокування — новий id невідомий іншим транзакціям до коміту, тож циклу немає. Майбутні потоки (6.4+) мають дотримуватися того самого порядку |
| Час | один джерело — годинник PostgreSQL: `clock_timestamp()` (не `now()`, тобто не початок транзакції), прочитаний **після** блокування й обрізаний до мілісекунд (`TIMESTAMPTZ(3)`). Момент видачі не раніший за найновіший токен акаунта, а момент погашення — за сам токен (`GREATEST`), тож CHECK `email_tokens_times_valid` тримається навіть із рядками від годинника, що поспішає. Годинник застосунку (`Clock`) для токенів не використовується; інстанси API з різним часом узгоджені |
| FK | `email_tokens.user_id → users.users(id)` `ON DELETE / UPDATE RESTRICT`; relation-поле `fk_user` ізольоване B6 |

## 5. Поширені паролі

`modules/auth/domain/common-passwords.ts` — **локальний** список, складений вручну з найвідоміших публічних списків поширених і зламаних паролів та їхніх українських і «розкладкових» варіантів (`ghjcnjgfhjkm`). Нічого не завантажується, пароль нікуди не надсилається. `domain/chosen-password.ts` порівнює форму NFKC → нижній регістр → лише літери й цифри і відхиляє:

- пароль зі списку; базове слово зі списку з прикрасами з цифр / символів (`Password2026!`, `кохання2026!`);
- проходи клавіатури чи абетки (латинської, української), також у зворотному напрямку; повтори короткого фрагмента (`abcabcabcabc`, `dragondragon`);
- пароль, побудований з email (локальна частина, частини домену), handle чи display name.

Застосовується лише там, де пароль **обирають** (реєстрація; згодом зміна / відновлення), не під час входу. Помилка `PASSWORD_TOO_COMMON` нічого не каже про сам пароль.

## 6. Ліміти

Фіксовані вікна в Redis, спільні для всіх інстансів (`application/registration-limits.ts`, адаптер `infrastructure/redis/redis-rate-limiter.ts`). Рахується кожен запит, прийнятий чи ні — ліміт відповідає однаково незалежно від існування акаунта. Email — у канонічній формі.

| Дія | За IP | За email |
|---|---|---|
| register | 10 / год | 5 / год |
| resend | 20 / год | 3 / год |
| verify | 30 / 10 хв | — |

- Ключ — `ratelimit:{bucket}:{sha256(суб'єкт)}`: ні email, ні IP у Redis немає. `INCR` + `EXPIRE … NX` + `TTL` в одній `MULTI` (`RedisService.incrementWithTtl`): ключ ніколи не існує без TTL (`noeviction`).
- **Fail closed:** Redis недоступний → 503, запит не пропускається без ліміту. Це стосується й короткого вікна після старту: `RedisService` підключається, не блокуючи старт, тож поки з'єднання не встановлене, маршрути відповідають 503, а `GET /api/health/ready` — `down`. Трафік слід пускати лише після 200 від readiness (так роблять і Testcontainers-тести).
- **Хешування:** крім ліміту за IP, `BoundedPasswordHasher` обмежує Argon2id для всього процесу: 4 одночасно, 64 в черзі, далі — одразу 503 (`PasswordHasherBusyError`) замість необмеженої черги (~19 MiB пам'яті на хеш).
- IP — адреса сокета: довіреного проксі ще немає (див. §9, конфлікт 7).

## 7. Доставка листів

- `platform/mail` (**B8**: `nodemailer` — лише тут; сам `platform/mail` — лише з `modules/*/infrastructure`): одне з'єднання на лист, таймаути з'єднання / привітання / сокета 5 / 5 / 10 с, без TLS (лише локальний сервер), без доступу до файлів і URL, без логера nodemailer; адресат передається як один об'єкт-адреса — рядок не може стати списком отримувачів. Помилки — `MailDeliveryError` без причини (відповіді сервера можуть містити адреси).
- `VerificationMailOutbox` (`modules/auth/infrastructure/mail`): `send` повертається одразу; доставка у фоні, 2 повтори (через 2 і 10 с), до 500 листів у роботі (далі — відкидається з подією), під час зупинки — без нових повторів і не довше 5 с очікування.
- Текст листа українською, лише посилання (з довіреної конфігурації, не з заголовків запиту) і попередження «якщо це були не ви — не відкривайте посилання».
- **Відновлення:** лист, що так і не дійшов, відновлюється повторним надсиланням (AUTH-2) — акаунт існує й неверифікований, нове посилання інвалідує старе. Те саме — після рестарту процесу (листи в роботі втрачаються).
- Події (`EventLog`, Pino): `auth.verification_mail.sent { attempt }`, `…failed { attempts }`, `…dropped` — без адреси, посилання й токена.

## 8. Архітектура і файли

- `apps/api/src/modules/auth/`: `domain/{common-passwords,chosen-password,email-token}.ts`; `application/registration.service.ts`, `registration-{limits,errors}.ts`, порти `email-token-repository`, `email-tokens`, `rate-limiter`, `verification-mailer`, розширений `user-directory` (помилки `users` перекладаються адаптером у власні помилки порту); `inbound/http/registration.controller.ts`; `infrastructure/persistence/prisma-email-token.repository.ts`, `redis/redis-rate-limiter.ts`, `security/bounded-password-hasher.ts`, `mail/*`; композиційний корінь `auth-http.module.ts` (`AuthHttpModule`, експортується з `index.ts`).
- `users`: `UsersFacade.normalizeNewAccount`, `canonicalEmail`, `getByEmail`, `isHandleAvailable`, `markEmailVerified`; `normalizeEmail` додатково відхиляє `, ; < > ( ) [ ] " \ :` і керівні символи.
- Платформа: `platform/mail/`, `platform/config/mail-config.ts`, `platform/http/{api-error.exception,error-codes,json-body.guard}.ts` (фільтр приймає `ApiErrorException` з конкретним кодом і `Retry-After`; голий HTTP-статус і далі дає лише платформний код), `platform/observability/event-log.module.ts`, `shared/event-log.ts`; `RedisService.incrementWithTtl`; `AppModule.forRoot({ logger, authHttp })`.
- Контракти: `packages/contracts/src/auth.ts`; нові `ErrorCode`: `INVALID_EMAIL`, `INVALID_HANDLE`, `INVALID_DISPLAY_NAME`, `INVALID_PASSWORD`, `PASSWORD_TOO_COMMON`, `HANDLE_TAKEN`, `INVALID_VERIFICATION_TOKEN`.
- Міграція `20261204120000_auth_email_tokens` — лише expand: новий enum `auth.email_token_purpose` (`verify_email`; 6.5 додасть свій) і порожня таблиця; CHECK: хеш SHA-256, узгоджені часи, «використаний або замінений, не обидва». Попередні міграції не змінено.

## 9. Конфлікти документів і прийняті рішення

1. **Сесія після реєстрації.** PRODUCT AUTH-2 і SECURITY §2 («до верифікації доступні лише вихід і повторне надсилання листа») передбачають, що неверифікований користувач має сесію. Але сесія (cookie) лише для нової адреси порушила б AUTH-1: відповідь розкрила б, чи email зайнятий. **Рішення:** реєстрація сесію не створює; resend приймає email без автентифікації й відповідає нейтрально; як поводиться вхід неверифікованого акаунта — вирішує 6.4.
2. **Web-демо проти AUTH-1 / SECURITY.** `apps/web` `AuthApiPort.register` повертає `'email-taken'` (розкриває існування), `verify` створює сесію, використовує 6-значні коди замість посилань і мінімум пароля 8 замість 10. **Рішення:** backend іде за AUTH-1 / SECURITY; web-адаптери узгоджуються в 6.7.
3. **Доставка через BullMQ.** ARCHITECTURE §5.3 і TECH_STACK (bullmq «Auth (листи)») передбачають чергу BullMQ. BullMQ не встановлено, а job у Redis мусив би зберігати токен у відкритому вигляді (у БД — лише хеш). **Рішення:** фонова доставка в процесі після коміту з обмеженими повторами; відновлення — resend. Перегляд — разом із BullMQ (Stage 12) або вибором провайдера (A-6).
4. **Rate limiting.** SECURITY §6 називає `@nestjs/throttler` з Redis-сховищем; перевіреного пакета Redis-сховища для throttler немає, нових залежностей без погодження не додаємо. **Рішення:** власний fixed-window лімітер на наявному `RedisService` для маршрутів 6.3; глобальний ліміт і ліміти входу з прогресивною затримкою — 6.4.
5. **Формат помилки.** SECURITY §6 описує `{ code, message, details? }`, а контракт `ApiErrorSchema` (Stage 5.4) — strict без `details`. **Рішення:** лишається контракт; конкретне поле передається кодом (`INVALID_HANDLE` тощо).
6. **Handle як побічний канал.** AUTH-1 просить handle під час реєстрації, а handle публічно унікальні. Зайнятий handle перевіряється **до** email, тож 409 не залежить від адреси. Залишковий канал: можна «перевірити» email, зареєструвавши його з новим handle — але це створює акаунт і надсилає листа власнику адреси, у межах лімітів.
7. **IP клієнта.** Без `trust proxy` (деплой, Stage 14) ліміти за IP рахуються за адресою сокета; за reverse proxy всі клієнти мали б один IP. Налаштування довіреного проксі — разом із Nginx.

## 10. Відомі обмеження

- **Попереднє захоплення акаунта.** Хтось може зареєструвати чужу адресу зі своїм паролем; власник отримає лист, якого не просив, і, підтвердивши, верифікує акаунт із чужим паролем. Пом'якшення: текст листа; повторна реєстрація зайнятої адреси листа не надсилає. Повне закриття — відновлення пароля з підтвердженням адреси (6.5), яке задає новий пароль і завершує сесії.
- Лист «акаунт уже існує» на повторну реєстрацію не надсилається (без входу й відновлення, 6.4–6.5, йому нема куди вести).
- resend для неверифікованого акаунта робить на одну транзакцію більше, ніж для невідомої адреси (мілісекунди); відповідь однакова.
- Сторінки `/verify-email` у web ще немає (6.7).

## 11. Тести

- **Unit / HTTP** (`npm run test`): правила пароля, канонічні поля й `markEmailVerified` у `users` (контракт репозиторію на in-memory), `RegistrationService` з in-memory портами (транзакція, нейтральність, ліміти, fail closed, зайнятий handle, збій БД — без листа, втрачений лист → resend), контракт `EmailTokenRepository` (in-memory: час сховища, не раніший за найновіший токен, «старіння» замість зміни годинника), повторна перевірка resend під блокуванням (підтверджено / призупинено тим часом — без токена й листа), `BoundedPasswordHasher`, `VerificationMailOutbox` (повтори, відкидання, зупинка, події без адрес), HTTP-контракт маршрутів (коди, 415, однакові байти відповідей, `no-store`, GET не верифікує, логи без email / пароля / токена), коди помилок і `Retry-After`, конфіг пошти й opt-in, старт без налаштувань.
- **Testcontainers** (`npm run test:containers`, лише CI — job «Integration tests (Testcontainers …)» у `database.yml`): PostgreSQL 18 + Redis 8 + **Mailpit** (той самий образ, що в `compose.dev.yml`; тест-пресет перевіряє це). `test/containers/auth-registration.int.test.ts` — справжній API з `RIFTROOM_AUTH_HTTP=enabled`: справжня SMTP-доставка до Mailpit і читання посилання через його HTTP API, верифікація, ідемпотентність, GET нічого не змінює, нейтральні відповіді, конкурентні реєстрації / верифікації / resend, заміна токена, строк 24 год (рядки «старіють» SQL-ом — час задає PostgreSQL), **детерміновані інваріанти серіалізації**: тест сам тримає advisory-блокування акаунта, ставить запити в чергу в заданому порядку (перевіряє `pg_locks`) і відпускає — resend, що чекав, бере час після блокування й не старіший за токен, закомічений тим часом; верифікація → resend: resend не видає токена й не надсилає листа (Mailpit після `settled()` черги); resend → верифікація: старий токен замінено (400), новий працює, ліміти й ключі Redis (лише хеші, з TTL), «завислий» SMTP (відповідь одразу, рядки закомічені, подія `failed`, відновлення через resend), Redis недоступний → 503 без акаунта, відсутність витоків у логах, контракт `PrismaEmailTokenRepository`. `test/containers/auth-email-tokens.int.test.ts` — міграція з нуля й оновлення з даними Stage 6.2, FK і CHECK. Після тестів CI перевіряє, що контейнерів і томів не лишилося; тест чистить Mailpit.
- `database.yml`: 5 міграцій, 6 таблиць, 3 FK `auth → users` (RESTRICT), drift-перевірка, старт процесу з увімкненим opt-in без налаштувань.
