# Stage 7 — Realtime і Presence

Одне Socket.IO-з'єднання на вкладку між web і API: автентифіковане cookie-сесією, захищене строгим allowlist `Origin`, масштабоване через Redis на кілька інстансів API. На ньому побудовано час кімнати (`time.ping` / `ServerClock`), presence і примусове від'єднання при завершенні сесії.

Усе працює лише за тим самим **локальним opt-in**, що й auth (Stage 6.3–6.7): API з `RIFTROOM_AUTH_HTTP=enabled`, web у `vite` dev з `VITE_RIFTROOM_AUTH_HTTP=enabled`. Інші режими не змінилися:

- **Демо** (типовий web-build, `:4173`) не має сервера. Realtime-клієнт там не створюється (`realtime: null`), годинник локальний. Код Socket.IO / engine.io до бандла не потрапляє: адаптер сокета є лише в наборі local-API, який завантажується динамічним імпортом. Перевірено пошуком по `dist`. Сам невеликий `createRealtimeClient` у бандлі є, бо composition root імпортує його статично, але в демо він не викликається.
- **API без opt-in** не створює ні Socket.IO, ні presence.

Production-guard auth не змінено.

Архітектура — [ARCHITECTURE.md §9](../ARCHITECTURE.md), безпека — [SECURITY.md §5](../SECURITY.md#5-websocket).

## 1. Контракти (`packages/contracts/src/realtime.ts`)

| Що | Значення |
|---|---|
| Шлях | `REALTIME_PATH = '/ws'`, транспорт лише `websocket` |
| Розмір кадру | `REALTIME_MAX_PAYLOAD_BYTES = 65536` (64 КБ) |
| Команди клієнт → сервер | `REALTIME_COMMANDS`: `time.ping` (`{}` → `{ serverTime }`) |
| Події сервер → клієнт | `REALTIME_EVENTS`: `presence.changed` (`{ userId, status, at }`), `session.ended` (`{}`) |
| Ack | `{ ok: true, data } \| { ok: false, code }`; коди `INVALID_PAYLOAD`, `UNKNOWN_EVENT`, `RATE_LIMITED`, `UNAVAILABLE`, `INTERNAL` |
| Відмова handshake | `connect_error.data.code`: `UNAUTHENTICATED`, `SERVICE_UNAVAILABLE`, `TOO_MANY_CONNECTIONS`; чужий Origin відхиляється ще до upgrade, без коду |
| Кімнати | `realtimeRooms.user(id)` → `user:{id}`, `realtimeRooms.session(id)` → `session:{id}` |

Кожна команда й подія має Zod-схему. Сервер валідує вхідні payload і власні вихідні події. Клієнт валідує ack і події.

Відхилення від ескізу ARCHITECTURE §9.1: замість пари інтерфейсів `ServerToClientEvents` / `ClientToServerEvents` використано реєстри `REALTIME_COMMANDS` / `REALTIME_EVENTS` (ім'я → схема). Типи виводяться з них, тож нова команда — це один запис.

## 2. API: `platform/realtime` (7.1)

Сирий `socket.io` 4.8.4 на HTTP-сервері Nest. `@nestjs/websockets` / `@nestjs/platform-socket.io` не встановлювали: декоратори шлюзу не потрібні, а життєвим циклом керує `RealtimeGateway` (`onApplicationBootstrap` / `beforeApplicationShutdown`).

- **`RealtimeModule.forRoot({ imports, allowedOrigins, limits })`** підключається в `AppModule.forRoot` лише разом з auth HTTP.
- **Handshake:**
  1. `allowRequest` пропускає лише точний `Origin` з `RIFTROOM_ALLOWED_ORIGINS` (той самий allowlist, що й для REST). Без Origin — відмова.
  2. Middleware читає cookie сесії і перевіряє її через порт `SessionValidator` (реалізація в `auth`). Відмова — `UNAUTHENTICATED`; збій Redis/PostgreSQL — `SERVICE_UNAVAILABLE`.
  3. Ліміт з'єднань на акаунт (Redis ZSET `rt:conns:{userId}` з орендами, атомарний Lua, спільний для всіх інстансів). Відмова — `TOO_MANY_CONNECTIONS`.
- **Кімнати:** сокет одразу входить у `user:{id}` і `session:{id}`. Інші кімнати (розмови, кімнати прослуховування) приєднує лише сервер — з'являться в наступних етапах.
- **Команди:** `onAny` → чи відома команда → Zod → token bucket на сокет → обробник → ack. Помилка обробника — `INTERNAL`, у лог іде лише назва команди.
- **Повторна перевірка:** кожні `sessionRecheckMs` сесії підключених сокетів перевіряються знову. Це запасний механізм на випадок, якщо пряме від'єднання (7.5) не дійшло.
  - Перевірка йде через той самий `SessionValidator`, що й HTTP-запит, тож відкрита вкладка з живим з'єднанням вважається активністю: `last_seen_at` оновлюється так само, як від запитів. Абсолютний строк сесії від цього не продовжується.
  - Токен сесії зберігається лише в пам'яті інстансу. Поки сокет не підключився остаточно, токен і місце в ліміті з'єднань тримає `WeakMap` з ключем-сокетом. Клієнт, що пішов між handshake і `connection` (socket.io такий сокет відкидає без `disconnect`), не лишає токена, а його місце в Redis звільняється одразу при закритті з'єднання. Це стосується й випадку, коли з'єднання закрилося, поки сховища ще відповідали. Оренда (90 с) лише обмежує місце, звільнити яке не вдалося. Після `connection` прибирає `disconnect`, як і раніше (`test/realtime-gateway.test.ts`).
- **Redis adapter** (`@socket.io/redis-adapter` 8.3.0, ключ `riftroom:ws`) доставляє broadcast і `disconnectSockets` між інстансами. Pub/sub-клієнти створює `RedisService.createPubSub()`. Publisher обгорнуто так, що відмова PUBLISH (Redis недоступний) не валить процес.
- **B7:** `platform/realtime` не імпортує `platform/redis`. Порт `REALTIME_BROKER` (commands + publisher + subscriber) реалізує `modules/auth/infrastructure/realtime/auth-realtime.module.ts`, який і активує `RedisModule`.
- **Завершення роботи:** локальні сокети від'єднуються, engine закривається до того, як Nest закриває HTTP-сервер.

### Ліміти (`DEFAULT_REALTIME_LIMITS`)

| Ліміт | Типово |
|---|---|
| З'єднань на акаунт (усі інстанси) | 16 |
| Оренда з'єднання / heartbeat | 90 с / 30 с |
| Команд: burst / за секунду (на сокет) | 20 / 10 |
| Повторна перевірка сесій | 5 хв |
| Калібрування годинника до Redis `TIME` | 60 с (на старті — швидкі повтори) |
| Кадр | 64 КБ (`maxHttpBufferSize`), більший кадр закриває сокет |

## 3. Web: один `RealtimeClient` на вкладку (7.2)

- `platform/realtime/realtime-socket.ts` — порт сокета. `socket-io-socket.ts` — адаптер `socket.io-client` 4.8.4: `websocket`, `withCredentials`, без власного reconnect.
- `createRealtimeClient` має статуси `idle` / `connecting` / `online` / `reconnecting` / `refused`:
  - **Reconnect** — власний backoff з equal jitter: база 1 с, стеля 30 с (`backoff.ts`). Шторм перепідключень після деплою розподіляється в часі.
  - `io server disconnect` без `session.ended` — це фактично зупинка інстансу (деплой, перезапуск): завершення сесії й повторна перевірка завжди спершу надсилають `session.ended`. У цей момент з'єднання втрачають усі клієнти інстансу, тому перша спроба рівномірно розподіляється у вікні `SERVER_DISCONNECT_SPREAD_MS` (5 с, full jitter), а далі йде звичайний backoff. Так немає шторму перепідключень (ризик Stage 7 у ROADMAP).
  - `UNAUTHENTICATED` → `refused` + `onSessionEnded`. Подія `session.ended` → `onSessionEnded`.
  - `command()` повертає ack: `UNAVAILABLE` офлайн або за тайм-аутом 5 с, `INVALID_PAYLOAD` до відправлення, `INTERNAL` на неочікувану відповідь.
  - `on()` валідує події. `onConnect({ reconnect })` — це `onReconnect` з ARCHITECTURE §9.3.
- **Composition root** (`create-app.ts`) створює клієнт рівно один раз, лише якщо набір адаптерів дає `realtimeSocket` (тільки local-API). `bindRealtimeToSession` (`app/composition/realtime-session.ts`):
  - стартує з'єднання, коли Auth бачить підтверджений акаунт, і зупиняє при виході;
  - після кожного (пере)підключення синхронізує `ServerClock`;
  - на `onSessionEnded` просить Auth перечитати сесію. Якщо сервер усе ще бачить той самий акаунт — одна нова спроба, далі очікування. Право на цю спробу відновлюється після кожного успішного з'єднання, тож циклу немає.
- Навігація й переміщення віджетів (Dock ↔ Stage) не створюють і не перепідключають сокет: клієнт живе в composition root, а не в екранах.
- **Правило F6:**
  - `scripts/check-singletons.mjs` (у `npm run check:arch`) дозволяє викликати `createRealtimeClient`, `createServerClock` і `createSocketIoSocket` лише в `app/composition/**`, по одному виклику на файл. Те саме правило вже описує `createPlaybackModule` / `createPlaybackEngine` для Stage 8. Тести в `scripts/tests/singletons.test.mjs` (фікстури з порушеннями).
  - Runtime-guard у dev: друга жива копія клієнта кидає `SecondRealtimeClientError`. Після `dispose` (HMR) нова копія дозволена.
- Vite dev-проксі: `/ws` → API (`ws: true`, `changeOrigin: false`), щоб `Origin` браузера доходив до API без змін.

## 4. Час кімнати (7.3)

- **API.** `ServerTime` калібрується до Redis `TIME`: 5 вимірів, береться вимір з мінімальним RTT, зсув = `TIME + RTT/2 − локальний час`. Повторює калібрування кожні 60 с. На старті, поки Redis ще підключається, повторює швидко (250 мс, 500 мс, …); попередження `realtime.clock.calibration_failed` — лише якщо збій триває. `time.ping` відповідає `{ serverTime }` — час кімнати однаковий на всіх інстансах.
- **Web.** `createServerClock({ ping })` робить 5 `time.ping`, бере вимір з мінімальним RTT, дає `now()`, `offsetMs()` і `rttMs()`. Синхронізується після кожного (пере)підключення і кожні 5 хв. Паралельні виклики `sync` об'єднуються. У демо — `createLocalClock`.

## 5. Presence (7.4): `modules/presence`

Гексагональний модуль. Його фасад — `PresenceFacade.isOnline(ids)`.

- **Модель.** Акаунт онлайн, поки має хоча б один автентифікований сокет на будь-якому інстансі. Офлайн стає лише після паузи `offlineGraceMs` (10 с) без жодного сокета. Тому перезавантаження сторінки — навіть якщо новий сокет потрапив на інший інстанс — не дає «мерехтіння».
- **Redis** (усе з TTL, `noeviction`):
  - `presence:conns:{userId}` — ZSET сокетів акаунта, score = кінець оренди. Оренда 90 с, поновлюється heartbeat кожні 30 с; ключ живе до останньої оренди + пауза.
  - `presence:online` — ZSET онлайн-акаунтів, score = коли перевірити знову. Членство і є статусом. TTL ключа посувається кожним записом.
- **Атомарність.** Підключення, відключення й «sweep» — Lua-скрипти. Кожен інстанс робить sweep кожні 2 с; `ZREM` вирішує, хто повідомить про офлайн, тож повідомлення буде **рівно одне**. Сокети інстансу, що впав без відключення, закінчуються з орендою.
- **Аудиторія.** Порт `PresenceAudience`. До Stage 9 (дружба, `social`) його реалізація `NoAudienceYet` відповідає «нікому»: presence відстежується, але `presence.changed` не залишає сервер (SECURITY §1: presence лише друзям). Stage 9 замінить адаптер на реалізацію через `SocialFacade`.
- **Доставка.** `presence.changed` через `RealtimeHub.emitToUsers` у кімнати `user:{id}` отримувачів на всіх інстансах. Час — `ServerTime` (вирівняний до Redis).

## 6. Завершення сесії від'єднує сокети (7.5)

- Новий порт auth `SessionSockets` (`SESSION_SOCKETS`). `SessionsService.revokeAll` після запису `revoked_at` викликає `disconnect(ids)`. Це best effort: збій не скасовує revoke, а повторна перевірка з §2 закриє такі сокети пізніше.
- Адаптер `RealtimeSessionSockets` → `RealtimeHub.disconnectSessions`: подія `session.ended` у `session:{id}`, потім `disconnectSockets(true)` — на **всіх** інстансах через Redis adapter.
- Покриває всі шляхи через `revokeAll`: logout, завершення іншої сесії, «завершити всі інші», скидання пароля (усі сесії). Інші валідні сесії того самого акаунта не зачіпаються.
- Reconnect проходить handshake заново, тож завершена сесія отримує `UNAUTHENTICATED`. Web тоді перечитує сесію, стає guest і не перепідключається.

## 7. Тести

| Рівень | Що | Де |
|---|---|---|
| Контракти | схеми, ack, кімнати | `packages/contracts/test/realtime.test.ts` |
| API unit | Origin, token bucket, `ServerTime`, `RealtimeHub`; `SessionsService` → `SessionSockets`; `PresenceService` | `apps/api/test/realtime-platform.test.ts`, `modules/auth/tests/sessions.service.test.ts`, `modules/presence/tests/` |
| API integration (Testcontainers: PostgreSQL + Redis + Mailpit, **два** інстанси API) | handshake (cookie, Origin, polling → 400, ліміт з'єднань між інстансами), ack-коди, rate limit, 64 КБ; калібрування й час обох інстансів проти Redis `TIME`; broadcast між інстансами; revoke іншої сесії / logout / скидання пароля від'єднують сокети на обох інстансах і не чіпають інші; повторна перевірка; чисті логи | `apps/api/test/containers/realtime.int.test.ts` |
| Presence integration (два інстанси) | онлайн/офлайн із паузою, reload на інший інстанс без мерехтіння, дві вкладки, «мертвий» інстанс, heartbeat довше за оренду, logout, TTL на всіх ключах | `apps/api/test/containers/presence.int.test.ts` (аудиторію підмінено тестовою — дружби ще немає) |
| Web unit | `RealtimeClient` (backoff, розподіл після зупинки інстансу, refused, session.ended, ack, F6-guard), `ServerClock`, прив'язка до Auth, композиція з реальним router/Workspace/Auth: один сокет на навігацію й переміщення віджетів | `apps/web/src/platform/{realtime,clock}`, `apps/web/src/app/composition/realtime-session.test.ts`, `apps/web/src/app/realtime.integration.test.tsx` |
| Архітектура | B7 (і `socket.io-adapter`, `@socket.io/*`), F6 `check-singletons` | `npm run check:arch` |
| Браузер (Playwright, справжні API + PostgreSQL + Redis + Mailpit) | один WebSocket на вкладку при навігації й переміщенні Music Dock ↔ Stage; `time.ping` по ньому; чужий Origin і підроблена cookie відхиляються; сесія, завершена з іншого пристрою, одразу закриває сокет, і вкладка стає guest; обрив з'єднання → reconnect з backoff і повторною синхронізацією годинника; сесія, завершена під час обриву → reconnect відхилено, guest; logout закриває сокет | `apps/web/e2e-real/realtime-real.spec.ts` |

Справжній обрив у браузері моделюється через `page.routeWebSocket` з `connectToServer` (кадри йдуть до справжнього API, тест лише закриває обидва кінці). Емуляція офлайну Chromium не закриває відкритий WebSocket, а engine.io-client не слухає подію `offline` на `localhost`.

`e2e-real` запускає вся тека `npm run test:e2e:real --workspace @riftroom/web`. Тому новий spec виконується тим самим job `web-auth-e2e.yml`, що вже існує: workflow-файли не змінювалися.

## 8. Залежності

- `apps/api`: `socket.io` 4.8.4, `@socket.io/redis-adapter` 8.3.0; dev — `socket.io-client` 4.8.4 (інтеграційні тести).
- `apps/web`: `socket.io-client` 4.8.4.
- Override `ws` 8.23.0: безпека, див. [TECH_STACK.md §10](../TECH_STACK.md#10-overrides).

Install-скриптів немає, `allowScripts` не змінено.

## 9. Обмеження й наступні кроки

- Presence нікому не показується, доки немає дружби (Stage 9). Налаштування видимості `PresenceVisibility` з профілю (PROF-3) підключиться разом з аудиторією.
- Rate limit команд — на сокет. Ліміт «на користувача» реалізовано як кількість з'єднань; ліміт «на кімнату» з'явиться з кімнатами (Stage 10+).
- Web поки не показує статус з'єднання в UI. Клієнт і годинник готові для модулів, яким вони потрібні: чат, кімнати, presence друзів.
