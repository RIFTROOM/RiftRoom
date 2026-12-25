# RIFTROOM — архітектура

> **Статус:** Stage 0, цільова архітектура на затвердження.
> **Дата:** 2026-11-24.
> Рішення: [ADR-0001](decisions/0001-architecture.md) · [ADR-0002](decisions/0002-npm-workspaces.md) · [ADR-0003](decisions/0003-ui-architecture.md) · [ADR-0004](decisions/0004-playback-architecture.md).
> Структура каталогів і правила імпортів — [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md). Безпека — [SECURITY.md](SECURITY.md).

## 1. Коротко

| Рівень | Рішення |
|---|---|
| Стиль | **Modular Monolith + Hexagonal Architecture (Ports & Adapters)** на обох сторонах |
| Frontend | **один** React-застосунок `apps/web` (React + TypeScript + Vite), функціональні модулі в `src/modules/*` з шарами domain / application / infrastructure / presentation |
| Backend | **один** NestJS-застосунок `apps/api`, бізнес-модулі в `src/modules/*` з шарами domain / application / infrastructure / inbound |
| Спільне | `packages/contracts` (Zod-схеми транспорту), `packages/ui` (дизайн-система), `packages/config` (налаштування інструментів) |
| Monorepo | **npm Workspaces + Turborepo** ([ADR-0002](decisions/0002-npm-workspaces.md)) |
| Дані | PostgreSQL (схема на модуль), Redis (живий стан, presence, кеш, черги, pub/sub) |
| Real-time | Socket.IO, одне з'єднання на вкладку, server-authoritative кімнати |
| Чого немає | Micro-Frontends, Module Federation, Shell/Remotes, runtime manifests, мікросервіси, CQRS / Event Sourcing за замовчуванням |

## 2. Загальна схема системи

```
┌──────────────────────────── Браузер (одна вкладка) ─────────────────────────────┐
│ apps/web — один React-застосунок                                                 │
│                                                                                  │
│  app/ (composition root) ── створює ОДИН раз, поза React-деревом:                │
│     HttpClient · RealtimeClient (1 сокет) · ServerClock · PlaybackEngine (1)     │
│     модулі: auth · workspace · playback · music · playlists · rooms · chat ·     │
│             social · profile · notifications                                     │
│                                                                                  │
│  React (presentation) лише відображає стан модулів і викликає їхні use cases     │
│  ┌──────── Dock ────────┐  ┌──────────────── Stage ─────────────────┐            │
│  │ ChatWidget           │  │ активний модуль / розділ / стрічка      │            │
│  │ MusicWidget          │  │                                         │            │
│  └──────────────────────┘  └─────────────────────────────────────────┘            │
└───────────────┬─────────────────────────────────┬────────────────────────────────┘
        REST /api (cookie, same-origin)     Socket.IO /ws (cookie + Origin)
                │                                 │
        ┌───────▼─────────────────────────────────▼───────┐      ┌────────────────────┐
        │ Nginx: TLS, статика web, reverse proxy, CSP      │      │ S3-compatible      │
        └───────┬─────────────────────────────────────────┘      │ аватари, аудіо     │
        ┌───────▼─────────────────────────────────────────┐      │ local-audio,       │
        │ apps/api — NestJS Modular Monolith (×N інстансів)│      │ бекапи             │
        │ inbound: HTTP controllers · WS gateways · jobs    │      └────────────────────┘
        │ модулі: auth · users · social · chat · music ·    │
        │         playlists · rooms · notifications ·       │      ┌────────────────────┐
        │         presence                                  │──────│ SMTP-провайдер     │
        │ outbound: Prisma · Redis · Socket.IO · BullMQ ·   │      │ (листи auth)       │
        │           MusicProvider adapters · Mailer         │      └────────────────────┘
        └───────┬──────────────────────────┬───────────────┘
           PostgreSQL                    Redis
     дані модулів (схема на модуль),  стан відтворення кімнат, presence,
     знімки стану кімнат              кеш сесій, rate limits, Socket.IO
                                      adapter, BullMQ
```

## 3. Modular Hexagonal Architecture

### 3.1 Два виміри меж

1. **Вертикально — модулі (bounded contexts).** Модуль володіє своїми даними, правилами й API. Інші модулі взаємодіють з ним лише через його **публічний API** (`index.ts`).
2. **Горизонтально — шари гексагона** всередині модуля. Залежності спрямовані **всередину**:

```
            ┌──────────────────────────────────────────────┐
            │ Inbound adapters / Presentation              │  HTTP, WS, jobs / React
            │   ┌──────────────────────────────────────┐   │
            │   │ Application                          │   │  use cases, порти,
            │   │   ┌──────────────────────────────┐   │   │  транзакції, стан застосунку
            │   │   │ Domain                       │   │   │  сутності, value objects,
            │   │   │ (чистий TypeScript)          │   │   │  правила, машини станів
            │   │   └──────────────────────────────┘   │   │
            │   └──────────────────────────────────────┘   │
            │ Infrastructure (outbound adapters)           │  Prisma, Redis, fetch,
            └──────────────────────────────────────────────┘  Socket.IO, провайдери
```

| Шар | Може залежати від | Не може залежати від |
|---|---|---|
| **domain** | `shared` kernel свого застосунку, `@riftroom/contracts` лише для ідентифікаторів-типів (див. нижче) | будь-яких фреймворків і бібліотек I/O: React, Zustand, TanStack Query, fetch-клієнтів, Socket.IO, NestJS, Prisma, ioredis, UI |
| **application** | domain, власні порти, `@riftroom/contracts` | конкретних адаптерів (HTTP, WS, Prisma, Redis, Socket.IO), React, UI; на backend дозволено лише DI-декоратори `@Injectable`/`@Inject` з `@nestjs/common`; на frontend дозволено лише `zustand/vanilla` для сховищ стану |
| **infrastructure** | application (реалізує його порти), domain, бібліотеки I/O, публічні API інших модулів (через адаптери) | presentation / inbound |
| **presentation / inbound** | application (use cases, стан), domain-типи для відображення, `@riftroom/ui` (frontend) | infrastructure свого модуля напряму (лише через composition root), внутрішні файли інших модулів |

**Правило про `contracts` у domain.** Domain не залежить від транспорту. Він може використовувати лише брендовані типи ідентифікаторів (`UserId`, `TrackId`…), бо це спільна мова системи. DTO, схеми запитів і подій живуть в application/infrastructure, де відбувається мапінг на доменні моделі.

### 3.2 Коли модуль отримує повний гексагон

Не кожен модуль потребує всіх шарів. Правило: **шар з'являється разом з першим кодом, який йому належить**.

| Модуль | Domain | Чому |
|---|---|---|
| rooms (FE + BE), playback (FE), workspace (FE), chat (BE), social (BE), auth (BE) | так | машини станів, інваріанти, політики доступу |
| music, playlists, notifications, presence, users, profile (FE) | мінімальний або відсутній на старті | переважно CRUD; бізнес-правила додаються, коли з'являються |

Простий UI **не отримує** порт/адаптер «на виріст». Компонент, що лише показує дані з use case, — це presentation без додаткових абстракцій.

### 3.3 Чому так

Повне обґрунтування — [ADR-0001](decisions/0001-architecture.md). Коротко: гексагон відділяє правила (синхронізація кімнат, компонування Workspace, членство в чатах, політики блокувань) від технологій, які зміняться (музичний провайдер, транспорт, стан-бібліотеки). Модульний моноліт дає межі без мережевих викликів і розподілених транзакцій; один frontend гарантує один плеєр і один сокет без Platform API та version skew.

## 4. Frontend

### 4.1 Модулі

| Модуль | Відповідальність | Domain (приклади) | Порти (приклади) |
|---|---|---|---|
| `auth` | сесія поточного користувача, вхід/вихід/реєстрація/відновлення, керування сесіями | `SessionState` (anonymous / unverified / authenticated) | `AuthApiPort` |
| `workspace` | компонування Dock / Stage, правила переміщення, збереження налаштувань | `WorkspaceLayout`, `computeLayout()`, інваріанти | `SurfaceNavigatorPort`, `LayoutPreferencesPort` |
| `playback` | **єдиний** `PlaybackEngine`, черга локального відтворення, драйвери, `SyncController` | машина станів відтворення, `expectedPosition`, політика корекції дрейфу | `PlaybackDriver`, `ClockPort`, `PlaybackDescriptorResolverPort` |
| `music` | пошук, каталог, «Улюблені», «Нещодавні», тексти, черга й музичний розділ | `Track` (view model), правила допуску в кімнату за capabilities | `MusicApiPort`, `PlaybackControlPort` |
| `playlists` | особисті та спільні плейлисти | порядок позицій (fractional index), права співавтора | `PlaylistsApiPort` |
| `rooms` | Listening Rooms: join/leave, команди, спільна черга, ролі, реакції | `RoomSnapshot`, права за роллю й політикою, застосування знімків за версією | `RoomsApiPort`, `RoomRealtimePort`, `RoomPlaybackPort` |
| `chat` | розмови, повідомлення, реакції, typing, прочитання, ChatWidget і розділ | `Conversation`, оптимістичні повідомлення, злиття подій за `clientMessageId` | `ChatApiPort`, `ChatRealtimePort`, `ConversationTimelinePort` |
| `social` | друзі, заявки, блокування, presence друзів | стани дружби | `SocialApiPort`, `PresenceRealtimePort` |
| `profile` | профілі, налаштування профілю й приватності | правила приватності для відображення | `ProfileApiPort` |
| `notifications` | стрічка сповіщень, бейдж, toast-и | лічильник непрочитаних, «не турбувати» | `NotificationsApiPort`, `NotificationsRealtimePort` |

Порівняння «модулі в `apps/web/src/modules`» проти «npm-пакет на модуль» і вибір першого варіанта — [ADR-0001](decisions/0001-architecture.md#frontend-модулі-в-застосунку-чи-окремі-пакети).

### 4.2 Платформний шар frontend

`apps/web/src/platform/` — технічні адаптери **без бізнес-логіки**, які існують в одному екземплярі:

| Компонент | Що робить |
|---|---|
| `http` | `HttpClient` поверх `fetch`: `credentials: 'same-origin'`, мапінг помилок у `ApiError` з `contracts`, валідація відповідей у dev/test |
| `realtime` | `RealtimeClient` — **єдине** Socket.IO-з'єднання: backoff з jitter, типізовані канали для модулів, хуки `onReconnect` |
| `clock` | `ServerClock` — оцінка зсуву годинника до «часу кімнат» за мінімальним RTT (`time.ping`) |
| `storage` | безпечна обгортка `localStorage` **лише для несекретних налаштувань** (компонування Workspace, гучність) |
| `observability` | Sentry, без PII й вмісту повідомлень |

Модулі **не імпортують** `platform` напряму. Вони оголошують порти, а composition root передає реалізації.

### 4.3 Стан

| Вид стану | Де | Інструмент |
|---|---|---|
| Серверний (списки, історія, профілі) | presentation-хуки модулів над use cases | **TanStack Query**; query keys — у модулі |
| Довгоживучий клієнтський (відтворення, компонування Workspace, активна розмова, чернетки) | application-сховища модулів, створені composition root | **`zustand/vanilla`** (`createStore`), читання в React через `useStore` |
| Ефемерний UI (відкритий поповер, hover) | компонент | `useState` |
| URL (що в Stage, яка розмова/кімната) | маршрутизатор | **React Router** (data mode) |
| Realtime-події | infrastructure-адаптери модулів → use cases → сховище або `ConversationTimelinePort` (кеш TanStack Query) | — |

Глобального «одного стору на все» немає: кожен модуль володіє своїм станом. Детально — [ADR-0003](decisions/0003-ui-architecture.md).

### 4.4 Взаємодія frontend-модулів

- Лише через публічний `index.ts` модуля. Глибокі імпорти заборонені й перевіряються CI.
- Граф залежностей між модулями **явний і ациклічний** (повна таблиця дозволених залежностей — [PROJECT_STRUCTURE.md §3.3](PROJECT_STRUCTURE.md#33-модулі-frontend)):

```
auth ◀──────────────── social, profile, music, playlists, chat, rooms, notifications (поточний користувач)
playback ◀── music ◀── playlists
    ▲          ▲  ▲
    │          │  └──── chat (картка треку в повідомленні)
    └──── rooms ┘
social ◀── rooms, chat, profile, playlists
workspace, playback — не залежать від жодного модуля (workspace отримує дескриптори віджетів від composition root)
notifications — лише auth (переходи до кімнат і розмов — за URL)
```

- Модуль-споживач оголошує **власний порт** (наприклад, `rooms/application/ports/RoomPlaybackPort`). Composition root передає публічний API постачальника (`playback`), якщо він структурно відповідає порту, або тонкий адаптер.

### 4.5 Workspace і модулі

Workspace не знає, що таке чат чи музика. Composition root реєструє **дескриптори dockable-модулів**:

```ts
// Контракт presentation-рівня (apps/web/src/modules/workspace/index.ts) — ілюстрація, не реалізація
interface DockableModuleDescriptor {
  id: DockableModuleId;            // 'chat' | 'music'
  dockOrder: number;               // 0 = зверху
  title: string;
  stagePath: (state: unknown) => string;   // куди веде «відкрити в Stage» (напр. /chat/:activeId)
  Surface: ComponentType<{ placement: 'dock-shared' | 'dock-full' | 'stage' }>;
}
```

- **Що в Stage — визначає URL** (`/`, `/chat/:id`, `/music/...`, `/rooms/:slug`, `/profile/:handle`…). Через `SurfaceNavigatorPort` workspace читає поточну «поверхню» і просить відкрити іншу.
- Domain-функція `computeLayout(activeSurface, dockables)` повертає `{ stage, dock[] }`. Інваріант «модуль не може бути в двох місцях» гарантується **побудовою**: Dock — це всі dockable-модулі мінус той, що в Stage.
- Workspace **не містить** бізнес-логіки музики чи повідомлень. Він не викликає use cases модулів; модулі не знають про компонування, лише про свій `placement`.
- PlaybackEngine і RealtimeClient живуть **поза React-деревом**, тому перемонтування віджета не може перезапустити музику чи створити друге з'єднання.

> **Реалізовано (Stage 4 PR B):** дескриптор розділено на domain-частину `DockableDefinition` (`id`, `dockOrder`, `basePath`, `param?` — з неї ж будуються маршрути) і presentation-частину `DockableSurface` (`label`, `icon`, `Surface`, `Mini?`); `computeLayout(surface, registry)` повертає `Result` і відмовляє на неможливих поверхнях; переміщення поки перемонтовує модуль (стабільні екземпляри — спайк PR C). Деталі — [WORKSPACE_DOMAIN.md](implementation/WORKSPACE_DOMAIN.md).

> **Stage 4 PR C ([ADR-0006](decisions/0006-stable-docking.md)):** при переміщенні модуль **перемонтовується**. Portal host відхилено за результатами спайку: віджети рендерять різне дерево для кожного `placement`, тож стабільний екземпляр не зберігає їхній стан. Усе, що має пережити переміщення, — в URL, у сховищах модулів (`zustand/vanilla`), у сервісах composition root і в `SurfaceMemory` workspace (прокрутка). Фокус переноситься явно на заголовок модуля.

### 4.6 Composition root (frontend)

`apps/web/src/app/` — єдине місце, де «збираються» реальні реалізації:

```ts
// apps/web/src/app/composition/create-app.ts — ілюстрація структури
export function createApp(config: AppConfig) {
  const http = createHttpClient(config.apiBase);
  const realtime = createRealtimeClient(config.wsPath);        // 1 з'єднання
  const clock = createServerClock(realtime);
  const playback = createPlaybackModule({                       // 1 PlaybackEngine
    drivers: [createHtmlAudioDriver()],
    clock,
    resolveDescriptor: createMusicHttpApi(http).resolvePlayback,
  });
  const auth = createAuthModule({ api: createAuthHttpApi(http), realtime });
  const music = createMusicModule({ api: createMusicHttpApi(http), playback: playback.api, session: auth.api });
  const rooms = createRoomsModule({ api: createRoomsHttpApi(http), realtime: realtime.channel('rooms'), playback: playback.api, session: auth.api });
  // …chat, social, playlists, profile, notifications
  const workspace = createWorkspaceModule({ navigator: createRouterSurfaceNavigator(), preferences: createLocalPreferences() });
  return { modules: { auth, music, rooms, /* … */ workspace }, dispose };
}
```

- Без DI-контейнера: явні фабрики й параметри. Обґрунтування — [ADR-0001](decisions/0001-architecture.md).
- **Напрямок залежностей — від composition root до модулів:** `app/composition` імпортує фабрики модулів і адаптерів; модулі та їхні адаптери ніколи не імпортують `app/` (правило F3).
- Адаптери можуть бути фабриками, що повертають об'єкт типу порту, або класами — відповідність порту перевіряє typecheck у composition root і контрактні тести (правило L7).
- `createApp()` викликається **один раз** у `main.tsx`; модулі передаються в React через провайдери контексту.
- У тестах той самий `createApp` збирається з fake-адаптерами.
- Правило CI: `createRealtimeClient` і `createPlaybackModule` викликаються лише в `app/composition/**`, а `createPlaybackEngine` — лише всередині `modules/playback/playback.module.ts` (одиничність екземплярів, правило F6).

### 4.7 Демо-адаптери (презентаційний MVP)

Для гілки `mvp` ([MVP.md](MVP.md)) composition root може зібрати застосунок з **демо-адаптерами** тих самих портів (локальний каталог `local-audio`, локальний демо-чат, демо-профіль без паролів) замість мережевих.

- Демо-адаптери живуть у `modules/*/infrastructure/demo/` і проходять ті самі контрактні тести портів, що й мережеві.
- Вибір — конфігурацією збірки (`VITE_APP_MODE=demo`, окремий `app/composition/adapters.demo.ts`, який **імпортує** demo-адаптери модулів; demo-адаптери не імпортують composition root — правило F9); domain і application не знають про режим.
- `PlaybackEngine`, `HtmlAudioDriver` і Workspace — ті самі, що в продукті; інваріанти одиничності й безперервності музики діють і в Demo.
- Демо-код не потрапляє в production-бандл (перевірка в CI).

## 5. Backend

### 5.1 Модулі

| Модуль | Відповідальність | Postgres-схема | Публічний API (фасад / події) |
|---|---|---|---|
| `auth` | облікові дані, сесії, верифікація email, відновлення пароля | `auth` | `AuthFacade.validateSession`, `revokeUserSessions`; події `UserRegistered`, `SessionRevoked` |
| `users` | акаунт, профіль, налаштування приватності | `users` | `UsersFacade.create`, `getById`, `getPublicProfiles(ids)`, `getPrivacy(id)` |
| `social` | дружба, заявки, блокування | `social` | `SocialFacade.areFriends`, `listFriendIds`, `isBlockedEitherWay`; події `FriendRequestSent`, `FriendshipAccepted`, `UserBlocked` |
| `presence` | online/offline за з'єднаннями | — (лише Redis) | `PresenceFacade.isOnline(ids)`; подія `PresenceChanged` |
| `chat` | розмови, учасники, повідомлення, реакції, прочитання | `chat` | `ChatFacade.isMember`; події `MessageCreated`, `MessageUpdated`, `MessageDeleted` |
| `music` | каталог треків, обкладинки, тексти, джерела, провайдери, playback descriptors, «Улюблені», «Нещодавні» | `music` | `MusicFacade.getTracks(ids)`, `getCapabilities(trackId)`, `resolvePlayback(trackId, userId)` |
| `playlists` | плейлисти, позиції, співавтори | `playlists` | `PlaylistsFacade.getTrackIds(playlistId, userId)` |
| `rooms` | кімнати, ролі, черга, історія, **синхронізація відтворення** | `rooms` + Redis | події `RoomCreated`, `RoomInviteSent`, `RoomTrackStarted` |
| `notifications` | збереження й доставка сповіщень | `notifications` | — (споживає події інших модулів) |

Profile — частина `users` (профіль не існує без акаунта). Повідомлення — частина `chat`. Реакції в кімнатах — ефемерні WS-події `rooms`, реакції на повідомлення — `chat`. Універсального модуля «reactions» немає.

### 5.2 Шари модуля

```
modules/rooms/
├─ index.ts            ПУБЛІЧНИЙ API: RoomsModule (Nest), RoomsFacade (інтерфейс + токен), типи подій
├─ rooms.module.ts     Nest-модуль: зв'язування портів з адаптерами (локальний composition root)
├─ domain/             RoomPlaybackState, машина станів, ControlPolicy, правила host migration
├─ application/
│  ├─ ports/           RoomRepository, RoomPlaybackStore, RoomClock, TrackCatalogPort,
│  │                   SocialGraphPort, RealtimePublisher, TrackEndScheduler, UnitOfWork, EventPublisher
│  ├─ use-cases/       CreateRoom, JoinRoom, ExecutePlaybackCommand, AdvanceTrack, MigrateHost…
│  └─ facade/          реалізація RoomsFacade
├─ infrastructure/
│  ├─ persistence/     Prisma-репозиторії (лише моделі схеми rooms)
│  ├─ redis/           Lua-скрипти стану відтворення, RedisRoomClock
│  ├─ jobs/            BullMQ-планувальник кінця треку
│  └─ modules/         адаптери до фасадів music, social (реалізують TrackCatalogPort, SocialGraphPort)
└─ inbound/
   ├─ http/            контролери REST
   ├─ ws/              обробники WS-команд rooms.*
   └─ jobs/            BullMQ-процесори (AdvanceTrack)
```

- Документований зразок модуля (генератора немає) — `users` ([API_MODULE_TEMPLATE.md](implementation/API_MODULE_TEMPLATE.md)): шари, явна активація БД в `infrastructure`, контрактний набір порту, інтеграційний тест адаптера на Testcontainers.
- Inbound-адаптери валідують вхід Zod-схемами з `contracts` (NestJS 12 `StandardSchemaValidationPipe`, перевірено в `@nestjs/common@12.6.0`) і викликають use cases. Жодної бізнес-логіки в контролерах і gateway-ях.
- **Application** — межа транзакції. Use case отримує порт `UnitOfWork` (`run(fn)`); реалізація в infrastructure — через `@nestjs-cls/transactional` з Prisma-адаптером. Фасади інших модулів, викликані всередині, приєднуються до тієї самої ambient-транзакції. Savepoints не використовуються: невдача вкладеного `run` робить усю одиницю роботи rollback-only, навіть якщо помилку перехоплено (контракт — `apps/api/src/shared/unit-of-work.ts`).
- Помилки домену — типізовані (`RoomControlDenied`, `VersionConflict`…); inbound-шар мапить їх на коди `ErrorCode` з `contracts` і HTTP-статуси.

### 5.3 Взаємодія backend-модулів

| Механізм | Коли | Приклад |
|---|---|---|
| **Фасад** (синхронно, через порт споживача) | потрібна відповідь зараз | `rooms` перевіряє `SocialGraphPort.isBlockedEitherWay` перед запрошенням |
| **Доменна подія** (in-process, **після коміту**) | побічна реакція, яка не повинна блокувати | `MessageCreated` → `notifications` |
| **BullMQ job** | відкладені, повторювані, довгі дії, що мають пережити рестарт | кінець треку в кімнаті, листи auth, доставка сповіщень. *Stage 6.3:* лист верифікації — фонова доставка в процесі з повторами без BullMQ (job тримав би токен у Redis); втрачений лист відновлюється через resend — [AUTH_REGISTRATION.md §9](implementation/AUTH_REGISTRATION.md#9-конфлікти-документів-і-прийняті-рішення) |

Заборонено: імпорт репозиторіїв, сервісів, Prisma-моделей чи внутрішніх файлів іншого модуля; запити до чужих таблиць; спільні таблиці.

Граф залежностей (через фасади, ациклічний):

```
auth ──▶ users
social ──▶ users
presence ──▶ social
chat ──▶ social, users
playlists ──▶ music, social
rooms ──▶ music, social, users
notifications ──▶ (типи подій social, chat, rooms; users для відображення)
music ──▶ —
```

**Transactional outbox** не вводиться на старті: між комітом і обробкою події можлива рідкісна втрата при падінні процесу. Для MVP-α прийнятно (сповіщення не критичні). Outbox — окремий ADR, щойно доставка події стане обов'язковою.

### 5.4 Платформний шар backend

`apps/api/src/platform/` — технічні механізми, що **не знають про бізнес-модулі**:

| Компонент | Що робить |
|---|---|
| `config` | Zod-схема env; некоректний env → процес не стартує |
| `database` | `PrismaService` (`@prisma/adapter-pg`), CLS-транзакції; доступний лише `modules/*/infrastructure/**` |
| `redis` | ioredis-клієнти за ролями, завантаження Lua-скриптів |
| `queue` | BullMQ-з'єднання й реєстрація черг |
| `mail` | SMTP-транспорт (`nodemailer`, B8) з таймаутами, без доступу до файлів і URL; лише локальний SMTP до A-6. Активується явно з `modules/*/infrastructure` (Stage 6.3) |
| `realtime` | Socket.IO-сервер, Redis-adapter, автентифікація handshake через порт `SessionValidator` (реалізує модуль auth), приєднання до `user:{id}` і `session:{id}` |
| `http` | префікс `/api`, Helmet, ліміти тіла, Origin-guard, глобальний фільтр помилок |
| `observability` | pino (redact), Sentry |
| `health` | liveness `/api/health` і readiness `/api/health/ready` (PostgreSQL і Redis через проби, які реєструють `platform/database` і `platform/redis` при активації; 200 / 503, лише стани `up` / `down` / `inactive`) |

`platform` залежить лише від бібліотек і `contracts`; модулі реєструють у ньому свої обробники (gateway-и, черги) через стандартні механізми Nest.

### 5.5 Дані

- **PostgreSQL**, одна база, **окрема схема на модуль** (`auth`, `users`, `social`, `chat`, `music`, `playlists`, `rooms`, `notifications`). Prisma multi-file schema: `prisma/schema/<module>.prisma`, кожна модель з `@@schema("<module>")`.
- Один Prisma Client технічно бачить усі моделі, тому межу перевіряє CI-скрипт `check-prisma-boundaries` (модуль звертається лише до моделей свого файлу схеми).
- **Foreign keys між схемами** — лише на «довідкові» сутності `users.users(id)` і `music.tracks(id)`. Інші міжмодульні зв'язки — ідентифікатори без FK, узгодженість — через події.
  **Stage 6.2 (рішення власника):** `auth.credentials` / `auth.sessions` → `users.users(id)` — справжні FK, `ON DELETE / ON UPDATE RESTRICT` (без каскаду). Prisma моделює FK лише як relation (інакше — drift), тож relation-поля міжмодульних FK називаються `fk_*`, існують лише для обмеження, і жоден код не може їх назвати — це перевіряє B6 разом із правилами схеми (лише на довідкову сутність, без каскадного видалення) — [USERS_AUTH_FOUNDATION.md §3](implementation/USERS_AUTH_FOUNDATION.md#3-модель-даних-і-міграції).
- **ID — UUIDv7**, генеруються в застосунку (потрібно для ідемпотентності й `clientMessageId`); PostgreSQL 18 має вбудований `uuidv7()` як запасний `DEFAULT`.
- Порядок у плейлистах і черзі кімнати — fractional indexing (`text COLLATE "C"`).
- Час — `timestamptz`. Soft delete — лише там, де видалення бачить користувач (повідомлення, плейлисти, акаунт з анонімізацією).
- **Міграції** — Prisma Migrate, лише сумісні зміни за схемою **expand → migrate → contract**; `prisma migrate deploy` в окремому кроці до rollout нової версії API.

Орієнтовна модель даних (уточнюється на етапах відповідних модулів):

```
auth.credentials        user_id PK→users.users (RESTRICT), password_hash (argon2id), created_at, updated_at
auth.sessions           id, user_id→users.users (RESTRICT), token_hash UNIQUE (SHA-256 hex), created_at, last_seen_at, expires_at, revoked_at, ip inet, user_agent
auth.email_tokens       id, user_id, purpose verify|reset, token_hash UNIQUE, expires_at, used_at
users.users             id, email UNIQUE (lower-case), role, status, email_verified_at, created_at, deleted_at (поки без deleted_at)
users.profiles          user_id PK→users.users, handle UNIQUE (канонічний, CHECK — P-6), display_name (NFC), avatar_key, bio (поки без avatar_key / bio)
users.privacy           user_id PK→users.users, who_can_message, who_can_invite, presence_visibility (немає рядка — безпечні дефолти)
social.friendships      user_low, user_high (PK, user_low < user_high), status pending|accepted, requested_by, created_at
social.blocks           blocker_id, blocked_id (PK), created_at
chat.conversations      id, type direct|group, title, direct_key UNIQUE, created_by, last_message_at
chat.members            conversation_id, user_id (PK), role owner|admin|member, joined_at, last_read_message_id
chat.messages           id, conversation_id, sender_id, body, track_id NULL, reply_to_id, client_message_id, edited_at, deleted_at
chat.message_reactions  message_id, user_id, emoji (PK)
music.tracks            id, title, artists text[], album, duration_ms NULL, attribution, genre, cover_version, has_lyrics
music.track_sources     id, track_id→music.tracks, provider, external_id; UNIQUE(provider, external_id)
music.likes             user_id→users.users, track_id→music.tracks (PK), created_at
music.recent_plays      user_id→users.users, track_id→music.tracks (PK), played_at (один рядок на трек, не журнал прослуховувань)
music.local_audio_tracks external_id (PK), метадані, storage_key, sha256, origin, license, rights jsonb, approved_by/at, withdrawn_at
playlists.playlists     id, owner_id→users.users, title, created_at, updated_at (visibility, is_collaborative, deleted_at — зі співавторами, 11.3)
playlists.collaborators playlist_id, user_id (PK), added_at (ще немає — 11.3)
playlists.playlist_tracks playlist_id, track_id→music.tracks (PK), position text COLLATE "C", added_at (added_by — 11.3)
rooms.rooms             id, slug UNIQUE, name, host_id, visibility, status, control_policy, playback_snapshot jsonb, playback_version, closed_at
rooms.members           room_id, user_id (PK), role host|cohost|listener|banned, invited_by
rooms.queue_items       id, room_id, track_id→music.tracks, position text COLLATE "C", added_by, played_at
rooms.play_history      id, room_id, track_id, started_at
notifications.notifications  id, user_id, type, payload jsonb, read_at, created_at
```

### 5.6 Composition root (backend)

- `AppModule` імпортує `PlatformModule` і бізнес-модулі. Нічого більше.
- Кожен `<module>.module.ts` — **локальний composition root** модуля: зв'язує свої порти з адаптерами (`{ provide: ROOM_REPOSITORY, useClass: PrismaRoomRepository }`) і експортує лише фасад.
- Порти — TypeScript-інтерфейси + Nest-токени (`Symbol`), оголошені в `application/ports`.
- Use cases не знають, що працюють у Nest: окрім `@Injectable`/`@Inject`, у них немає імпортів з `@nestjs/*`.

## 6. Domain boundaries: хто чим володіє

| Поняття | Власник (BE) | Власник (FE) | Як інші отримують |
|---|---|---|---|
| Користувач, профіль, приватність | users | profile (відображення), auth (поточна сесія) | `UsersFacade` / `getPublicProfiles` |
| Сесія | auth | auth | cookie; `AuthFacade.validateSession` |
| Дружба, блокування | social | social | `SocialFacade` |
| Онлайн-статус | presence | social (відображення) | WS-подія `presence.changed` друзям |
| Трек, джерело, capabilities | music | music | `MusicFacade`; `Track` у `contracts` |
| Локальне відтворення | — | playback | `PlaybackPublicApi` |
| Стан відтворення кімнати | rooms | rooms (знімки) + playback (виконання) | WS-знімки з версією |
| Розмова, повідомлення | chat | chat | REST + WS |
| Плейлист | playlists | playlists | `PlaylistsFacade.getTrackIds` |
| Сповіщення | notifications | notifications | події → BullMQ → WS |
| Компонування екрана | — | workspace | URL + локальні налаштування |

## 7. Потоки даних

### 7.1 Надіслати повідомлення

```
ChatSurface (React) ──▶ chat.sendMessage use case (FE application)
   │ оптимістично додає повідомлення в ConversationTimelinePort (кеш TanStack Query)
   ▼
ChatApiPort ──▶ HTTP adapter ── POST /api/conversations/:id/messages {clientMessageId, body}
                                    │
                                    ▼ inbound/http (Zod-валідація)
                         SendMessage use case (BE application)
                           ├ UnitOfWork.run: перевірка членства, блокувань, rate limit; INSERT
                           └ after commit: MessageCreated
                                    ├──▶ RealtimePublisher → conversation:{id} → message.created
                                    └──▶ notifications (BullMQ) → для учасників поза розмовою
ChatRealtimePort ◀── message.created ── всі вкладки учасників
   ▼
chat.handleIncomingMessage: зливає з оптимістичним за clientMessageId (без дубля)
```

Запис — **через REST** (єдиний шлях валідації, авторизації, ідемпотентності), доставка й ефемерні сигнали (typing) — через WS.

### 7.2 Команда відтворення в кімнаті

```
RoomSurface ──▶ rooms.requestPlay (FE) ──▶ RoomRealtimePort.emit('room.command', {type:'play', expectedVersion})
                                                  │
                                       inbound/ws (Zod, rate limit)
                                                  ▼
                                  ExecutePlaybackCommand (BE)
                                    ├ domain: ControlPolicy дозволяє?
                                    ├ RoomPlaybackStore (Redis Lua, атомарно): version+1, anchor = Redis TIME, startAt
                                    ├ RealtimePublisher → room:{id} → room.snapshot
                                    ├ TrackEndScheduler (BullMQ delayed, guard за playbackEpoch)
                                    └ write-behind знімка в Postgres
всі клієнти: rooms (FE) отримує snapshot ──▶ SyncController (playback) ──▶ PlaybackEngine ──▶ драйвер
```

### 7.3 Переміщення віджета

```
Кнопка «Відкрити музику» ──▶ workspace.openInStage('music')
   ──▶ SurfaceNavigatorPort.open('/music') (React Router)
   ──▶ computeLayout: stage = music, dock = [chat]
   ──▶ React рендерить Music у Stage (placement='stage'), Chat у Dock (placement='dock-full')
PlaybackEngine, RealtimeClient — не зачеплені (живуть поза React).
```

## 8. Ports & Adapters: каталог

| Порт | Сторона | Модуль | Адаптери |
|---|---|---|---|
| `AuthApiPort`, `MusicApiPort`, `ChatApiPort`… | FE | відповідні | HTTP-адаптери над `HttpClient`; fake у тестах |
| `ChatRealtimePort`, `RoomRealtimePort`, `PresenceRealtimePort`, `NotificationsRealtimePort` | FE | відповідні | канали `RealtimeClient`; fake-емітер у тестах |
| `ConversationTimelinePort` | FE | chat | кеш TanStack Query; in-memory у тестах |
| `SurfaceNavigatorPort` | FE | workspace | React Router; in-memory у тестах |
| `LayoutPreferencesPort` | FE | workspace | `localStorage` (несекретне); in-memory |
| `PlaybackDriver` | FE | playback | `HtmlAudioDriver` (local-audio); майбутні драйвери провайдерів; `FakeDriver` з керованим часом |
| `ClockPort` | FE | playback | `ServerClock`; `FakeClock` |
| `RoomPlaybackPort` | FE | rooms | публічний API playback (`attachController`) |
| `SessionValidator` | BE | platform/realtime, platform/http (`SessionGuard`, Stage 6.2); порт у `shared/session-validator.ts` | `AuthFacade` |
| `UnitOfWork` | BE | усі з транзакціями | `@nestjs-cls/transactional` + Prisma |
| `*Repository` | BE | усі | Prisma (лише своя схема); in-memory у unit-тестах |
| `RoomPlaybackStore`, `RoomClock` | BE | rooms | Redis Lua + `TIME`; in-memory + fake clock |
| `RealtimePublisher` | BE | chat, rooms, presence, notifications, social | Socket.IO server + Redis adapter; recording fake |
| `TrackEndScheduler` | BE | rooms | BullMQ delayed jobs; fake scheduler |
| `MusicProvider` | BE | music | `LocalAudioProvider`; майбутні провайдери |
| `PasswordHasher` | BE | auth | argon2id |
| `Mailer` | BE | auth | SMTP-провайдер; Mailpit у dev; fake у тестах |
| `ObjectStorage` | BE | users (аватари), music (local-audio) | S3-compatible; файлова система в dev |
| `SocialGraphPort`, `TrackCatalogPort`, `UserDirectoryPort` | BE | споживачі | адаптери над фасадами інших модулів |

## 9. Real-time

Детальна модель синхронізації — [ADR-0004](decisions/0004-playback-architecture.md).

### 9.1 З'єднання

- **Одне Socket.IO-з'єднання на вкладку.** Створює composition root (`RealtimeClient`), модулі отримують типізовані канали.
- Шлях `/ws`, транспорт — лише `websocket` (без long-polling → sticky sessions не потрібні).
- **Handshake:** cookie-сесія + строгий allowlist `Origin`. Без валідної сесії або з чужим Origin з'єднання відхиляється.
- Сервер одразу приєднує сокет до `user:{userId}` і `session:{sessionId}`. До `conversation:{id}` і `room:{id}` сокет приєднує **лише сервер** після перевірки членства.
- Події типізовані Zod-схемами в `contracts` (`ServerToClientEvents`, `ClientToServerEvents`), кожен вхідний payload валідується, кожна команда має ack `{ ok: true, data } | { ok: false, code }`, кожен сокет має rate limit.
- Revoke сесії → `disconnectSockets()` у `session:{id}`.
- Реалізація Stage 7 (контракти, ліміти, відхилення від цього ескізу) — [REALTIME.md](implementation/REALTIME.md).

### 9.2 Де живуть дані

| Сховище | Дані |
|---|---|
| PostgreSQL | акаунти, сесії, профілі, дружба, повідомлення, треки, плейлисти, кімнати (метадані, ролі, черга, історія), **знімок відтворення кімнати** (write-behind), сповіщення |
| Redis | **актуальний стан відтворення кімнат** і порядок їхньої активної черги, живі слухачі, presence, кеш сесій, rate limits, Socket.IO adapter, BullMQ |
| Лише WebSocket | typing, реакції в кімнатах, зміни presence, знімки кімнат |

Redis: `appendonly yes`, `appendfsync everysec`, `maxmemory-policy noeviction` (вимога BullMQ) → **кожен** кеш-ключ має TTL. Знімок кімнати при втраті Redis відновлюється з Postgres (кімната на паузі на останній позиції).

### 9.3 Reconnect

Після reconnect `RealtimeClient` викликає `onReconnect` модулів: rooms повторює `room.join` (повний знімок → seek), chat догружає повідомлення від останнього відомого id через REST, notifications інвалідує лічильник, `ServerClock` пере-вимірює зсув. Стан кімнати не залежить від пропущених подій.

### 9.4 Масштабування

API stateless; `@socket.io/redis-adapter` доставляє broadcast між інстансами. Інтеграційні тести синхронізації запускаються на **двох** інстансах API зі спільним Redis.

## 10. Playback

Повна модель — [ADR-0004](decisions/0004-playback-architecture.md). Головне:

```
                       ┌────────────── Frontend: modules/playback ───────────────┐
 rooms (FE) ──snapshots/commands──▶ SyncController ──▶ PlaybackEngine (1) ──▶ PlaybackDriver
 music (FE) ──play/queue──────────────────────────────▶   (машина станів)        ▲
                                                                                  │ DriverRegistry
                                                         PlaybackDescriptor ──────┘ (за provider)
                       └──────────────────────────────────────────────────────────┘
                                         ▲ resolvePlayback
                       ┌──── Backend: modules/music ─────┐
                       │ MusicProvider port → adapters   │  секрети провайдерів — лише тут
                       └─────────────────────────────────┘
```

- `PlaybackEngine` — один на вкладку, створюється composition root, не залежить від React і положення MusicWidget.
- Аудіоелемент (`HTMLAudioElement`) створює й тримає драйвер **поза React-деревом**.
- Engine має одного активного **controller-а**: `local` (власна черга користувача) або `room` (джерело знімків кімнати). Перехід у кімнату вимагає явної дії користувача.
- Внутрішня модель `Track` не прив'язана до провайдера; `ProviderCapabilities` визначають допуск у кімнату та стратегію корекції дрейфу.
- Перший провайдер — `local-audio` (власна бібліотека: лише файли зі схваленою заявою про права; HTTP Range, `sync: precise`) — [PLAYBACK_MUSIC.md](implementation/PLAYBACK_MUSIC.md).

## 11. Security

Повністю — [SECURITY.md](SECURITY.md). Ключове:

- Серверні сесії: opaque-токен 256 біт у cookie `__Host-rr_session` (`HttpOnly; Secure; SameSite=Lax; Path=/`), у БД — лише SHA-256 хеш.
- Same-origin для web, `/api`, `/ws` → CORS вимкнено в production.
- CSRF: `SameSite=Lax` + строгий allowlist `Origin` (fallback `Sec-Fetch-Site`) для всіх змінюючих запитів і WS handshake.
- Argon2id, rate limiting, RBAC + ресурсні політики в application-шарі (однакові для REST, WS і jobs).
- CSP без `unsafe-inline` / `unsafe-eval`; секрети лише на backend.

## 12. Deployment boundaries

| Артефакт | Що | Де |
|---|---|---|
| `web` | статична збірка Vite (`index.html` + hashed assets) | Nginx (origin) або S3/CDN; `index.html` — `no-cache`, assets — immutable |
| `api` | Docker-образ NestJS | N інстансів за Nginx |
| `migrate` | той самий образ, команда `prisma migrate deploy` | одноразовий крок перед rollout |
| Дані | PostgreSQL, Redis | внутрішня мережа; лише через `DATABASE_URL` / `REDIS_URL` |
| Файли | аватари, аудіо `local-audio` | S3-compatible |

- **Стартова конфігурація:** один VPS + Docker Compose (Nginx, api ×2 blue/green, postgres, redis, бекапи). Перехід на managed-сервіси — зміна env, не коду.
- **Build once, deploy many:** frontend без build-time секретів; публічна runtime-конфігурація — `GET /config/app.json` (лише публічні значення: Sentry DSN frontend, feature flags).
- web і api релізяться **узгоджено** з одного коміту, але розгортаються окремими кроками; API зберігає зворотну сумісність контрактів на час одного релізу (старі вкладки).
- Бекапи PostgreSQL — безперервне архівування WAL (WAL-G або pgBackRest — вибір у Stage 14 (Deployment)) + PITR, **до публічного запуску** (NFR-REL-3).

## 13. Тестування й архітектурні перевірки

Деталі — [ROADMAP.md](ROADMAP.md) (по етапах) і [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md) (правила імпортів).

| Рівень | Що | Інструменти |
|---|---|---|
| Unit — domain | машини станів (playback, rooms, workspace), політики доступу, `computeLayout`, корекція дрейфу | Vitest, fake clock |
| Unit — use cases | application з fake-адаптерами портів | Vitest |
| Integration | Prisma-репозиторії, Lua-скрипти, BullMQ, Socket.IO adapter з реальними Postgres і Redis | Vitest + Testcontainers |
| Contract | REST-відповіді й WS-події валідуються схемами `contracts`; snapshot JSON Schema контрактів | Vitest, `z.toJSONSchema` |
| Realtime | 2 інстанси API + Redis + кілька `socket.io-client`: однакові знімки, конкурентні команди, host migration, reconnect | Vitest + Testcontainers |
| E2E | ключові сценарії S1–S7, зокрема два браузерні контексти в одній кімнаті з `local-audio` | Playwright |
| Accessibility | axe у Storybook і в E2E; клавіатурні сценарії Workspace | Storybook a11y addon, `@axe-core/playwright` |
| Візуальні / інтерактивні | stories `@riftroom/ui` у всіх станах, interaction tests | Storybook (+ Vitest addon) |
| Архітектурні | межі шарів і модулів, ациклічність, одиничність PlaybackEngine/RealtimeClient, межі Prisma | dependency-cruiser, `check-prisma-boundaries`, `check-singletons` |

Пріоритет — бізнес-інваріанти й критичні сценарії, а не відсоток покриття.

## 14. Свідомо відкладено

| Що | Коли повертаємося |
|---|---|
| CQRS, Event Sourcing | коли конкретний модуль матиме вимоги до аудиту / відтворення історії, яких не покриває звичайна модель |
| Transactional outbox | коли доставка події стане обов'язковою (наприклад, білінг) |
| Мікросервіси | реальна потреба в незалежному масштабуванні модуля або окремій команді |
| OpenAPI | поява зовнішніх споживачів API (генерація з Zod) |
| Bearer-сесії для мобільних клієнтів | рішення про нативний клієнт |
| Kubernetes | вихід за межі одного-двох хостів |
| Окремі Redis за ролями | навантаження або вимоги до пам'яті |

## 15. Відкриті архітектурні питання

| # | Питання | Пропозиція | Коли |
|---|---|---|---|
| A-1 | npm `install-strategy=linked` разом із Turborepo | спайк у Stage 1; fallback — hoisted + правило depcruise проти phantom-залежностей | Stage 1 |
| A-2 | Збереження стану модуля при переїзді: лише винесений стан чи також «стабільні екземпляри» (portal-хост) | спайк у Stage 4 ([ADR-0003](decisions/0003-ui-architecture.md)) | Stage 4 |
| A-3 | Кілька вкладок одного користувача з відтворенням | одна вкладка-плеєр, інші — пульт (BroadcastChannel + сервер) | до Stage 12 (Rooms) |
| A-4 | PostgreSQL 18 чи 19 | 18.x до підтвердження сумісності Prisma з 19 | Stage 5 |
| A-5 | Redis чи Valkey (ліцензія Redis 8: RSALv2 / SSPLv1 / AGPLv3) | рішення власника; код сумісний з обома | Stage 5 |
| A-6 | SMTP-провайдер | будь-який з DKIM/SPF; у dev — Mailpit | Stage 6 |
| A-7 | Розміщення аудіо `local-audio` у production-подібних середовищах | S3-compatible + Range через Nginx | Stage 8 |
| A-8 | Production music provider | окремий ADR після дослідження ([ADR-0004](decisions/0004-playback-architecture.md)) | до публічного запуску |
| A-9 | Node.js 26 LTS (ціль документації) чи Node 22 LTS ≥ 22.22.2 (ближче до чинного фундаменту з `.nvmrc` = 22) | Node 26 — довша підтримка ([TECH_STACK.md](TECH_STACK.md#поточний-фундамент-репозиторію-і-розбіжності)) | до Stage 1 |
