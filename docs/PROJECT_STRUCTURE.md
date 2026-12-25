# RIFTROOM — структура проєкту

> **Статус:** Stage 0. Описує **майбутню** структуру. Каталоги створюються разом із першим кодом, який їм належить (порожніх «на виріст» не створюємо).
> Архітектура — [ARCHITECTURE.md](ARCHITECTURE.md). Рішення про monorepo — [ADR-0002](decisions/0002-npm-workspaces.md).

## 1. Дерево каталогів

```
RiftRoom/
├─ package.json                 корінь: workspaces, packageManager, engines, scripts, allowScripts, overrides
├─ package-lock.json            ЄДИНИЙ lockfile (вже є у фундаменті, поки без залежностей)
├─ .nvmrc                       версія Node.js для розробки й CI
├─ .editorconfig, .gitignore    вже є у фундаменті
├─ CONTRIBUTING.md              правила внеску (вже є)
├─ .npmrc                       engine-strict, allow-git=none, install-strategy (після спайку Stage 1)
├─ turbo.json                   граф задач Turborepo
├─ .dependency-cruiser.cjs      архітектурні правила (розділ 3)
├─ .oxlintrc.json               лінтинг
├─ .prettierrc.json             форматування
├─ .github/
│  ├─ workflows/                ci.yml (вже є: Repository + Security; розширюється з появою коду), deploy.yml (Stage 14)
│  ├─ rulesets/                 main.json, dev.json (вже є, активуються в налаштуваннях GitHub); mvp.json (MVP.md §10)
│  ├─ PULL_REQUEST_TEMPLATE.md   вже є
│  └─ dependabot.yml             вже є
│
├─ apps/
│  ├─ web/                      @riftroom/web — єдиний React-застосунок
│  │  ├─ index.html
│  │  ├─ vite.config.ts
│  │  ├─ public/                статичні файли (favicon, шрифти не тут — у ui)
│  │  └─ src/
│  │     ├─ main.tsx            точка входу: createApp() один раз → render
│  │     ├─ app/                COMPOSITION ROOT + каркас застосунку
│  │     │  ├─ composition/     createApp(), створення platform-сервісів і модулів, реєстр dockable-модулів
│  │     │  ├─ providers/       React-провайдери модулів, QueryClient
│  │     │  ├─ router/          дерево маршрутів, lazy-розділи, guards сесії
│  │     │  └─ layout/          AppLayout: WorkspaceFrame з @riftroom/ui + слоти Dock / Stage
│  │     ├─ platform/           технічні адаптери-одинаки, БЕЗ бізнес-логіки
│  │     │  ├─ http/            HttpClient (fetch), мапінг ApiError
│  │     │  ├─ realtime/        RealtimeClient (одне Socket.IO-з'єднання), типізовані канали
│  │     │  ├─ clock/           ServerClock (зсув до «часу кімнат»)
│  │     │  ├─ storage/         несекретні налаштування в localStorage
│  │     │  └─ observability/   Sentry
│  │     ├─ shared/             frontend shared kernel: Result, DomainError, assertNever, утиліти часу; без React
│  │     ├─ styles/             підключення токенів і глобальних стилів з @riftroom/ui
│  │     └─ modules/
│  │        ├─ auth/
│  │        ├─ workspace/
│  │        ├─ playback/
│  │        ├─ music/
│  │        ├─ playlists/
│  │        ├─ rooms/
│  │        ├─ chat/
│  │        ├─ social/
│  │        ├─ profile/
│  │        └─ notifications/
│  │
│  ├─ api/                      @riftroom/api — єдиний NestJS-застосунок
│  │  ├─ prisma/
│  │  │  ├─ schema/             base.prisma + <module>.prisma (multi-file, @@schema на модель)
│  │  │  ├─ migrations/
│  │  │  └─ seed.ts             лише dev / staging
│  │  └─ src/
│  │     ├─ main.ts             bootstrap
│  │     ├─ app.module.ts       лише імпорти PlatformModule і бізнес-модулів
│  │     ├─ platform/           config · database · redis · queue · realtime · http · observability
│  │     ├─ shared/             backend shared kernel: DomainError, Clock-інтерфейс, ідентифікатори
│  │     └─ modules/
│  │        ├─ auth/  users/  social/  presence/  chat/
│  │        ├─ music/  playlists/  rooms/  notifications/
│  │
│  └─ storybook/                @riftroom/storybook — лише dev-інструмент дизайн-системи (✅ створено)
│     ├─ .storybook/            main.ts, preview.tsx, manager.ts (темна тема)
│     ├─ vitest.config.ts       stories як тести в Chrome (addon-vitest) + axe
│     └─ src/
│        ├─ foundations/        Colors, Typography, Spacing, Radii, Motion, Accessibility (MDX) + blocks.tsx
│        ├─ prototypes/         прототипи дизайн-рішень D-2 / D-3 / D-13 (лише Storybook)
│        └─ stories/            stories компонентів @riftroom/ui, стани Workspace, Auth
│
├─ packages/
│  ├─ contracts/                @riftroom/contracts — транспортні контракти (Zod)
│  │  └─ src/
│  │     ├─ common/             ідентифікатори (UUIDv7, branded), ErrorCode, ApiError, пагінація, ack
│  │     ├─ auth/ users/ social/ presence/ chat/ music/ playlists/ rooms/ notifications/
│  │     └─ realtime/           карти подій ServerToClient / ClientToServer
│  ├─ ui/                       @riftroom/ui — дизайн-система (✅ створено: інструменти й базові примітиви)
│  │  ├─ components.json        конфігурація shadcn CLI
│  │  └─ src/
│  │     ├─ tokens/             tokens.css (примітиви + семантика), theme.css (Tailwind @theme), тести контрасту
│  │     ├─ styles/globals.css  єдиний CSS-вхід ("@riftroom/ui/styles.css"): Tailwind, шрифт, токени
│  │     ├─ primitives/         компоненти на основі shadcn/ui (Button, Input, Dialog, Slider…)
│  │     ├─ components/         navigation/ (NavigationSidebar) · workspace/ (WorkspaceFrame, Dock, Stage, Header, WidgetPanel) · chat/ (ChatWidget) · music/ (MusicWidget, MusicMiniPlayer) — PR B
│  │     ├─ brand/              WorkspaceFrame, NowPlaying, TrackRow, MessageBubble, AvatarWithPresence
│  │     ├─ tokens/index.ts     "@riftroom/ui/tokens": метадані семантичних токенів і WCAG-хелпери (для Storybook foundations)
│  │     ├─ motion/             токени руху для JS, RiftMotionConfig ("@riftroom/ui/motion")
│  │     ├─ lib/                cn() та інші чисто презентаційні утиліти
│  │     ├─ icons.ts            курований набір lucide-react
│  │     └─ index.ts            публічні named exports
│  └─ config/                   @riftroom/config — tsconfig-и, oxlint, prettier, пресети Vitest
│
├─ tests/
│  └─ e2e/                      @riftroom/e2e — Playwright (сценарії S1–S7, кімнати з двома контекстами)
│
├─ infrastructure/              з'являється в Stage 5 / Deployment
│  ├─ docker/                   compose.dev.yml (postgres, redis, mailpit), Dockerfile.api, Dockerfile.web
│  ├─ nginx/                    reverse proxy, CSP, кешування
│  └─ deployment/               blue/green API, міграції, бекапи
│
├─ scripts/                     verify-repository.mjs (вже є) + архітектурні перевірки: check-prisma-boundaries, check-singletons, check-workspace-deps
└─ docs/                        ця документація, REPOSITORY_GOVERNANCE.md (вже є), MVP.md
```

### Чого немає і чому

| Відсутнє | Чому |
|---|---|
| `apps/shell`, `apps/remotes/*`, `packages/remote-kit`, runtime manifest | Module Federation і Micro-Frontends відхилено ([ADR-0001](decisions/0001-architecture.md)) |
| `packages/player`, `packages/realtime-client`, `packages/api-client` | мають рівно одного споживача (`apps/web`), тому живуть у ньому: `modules/playback`, `platform/realtime`, `platform/http` |
| `packages/utils`, `packages/shared-types` | «смітник» без власника; спільні транспортні типи — це `contracts`, решта належить конкретному модулю |
| `packages/design-tokens`, `packages/icons` | токени — частина `ui`; іконки — `lucide-react` через `ui`. Окремі пакети — коли з'являться не-React споживачі |

## 2. Анатомія модуля

### 2.1 Frontend-модуль (повний гексагон)

```
apps/web/src/modules/chat/
├─ index.ts                     ПУБЛІЧНИЙ API для інших модулів і app/: типи, public API, presentation entry points
├─ chat.module.ts               фабрика createChatModule(ports) → { api, stores, useCases } — без імпортів infrastructure
├─ domain/                      Conversation, Message, правила злиття оптимістичних повідомлень; чистий TS
├─ application/
│  ├─ ports/                    ChatApiPort, ChatRealtimePort, ConversationTimelinePort, SessionPort
│  ├─ use-cases/                sendMessage, editMessage, markRead, handleIncomingMessage, startTyping…
│  └─ state/                    chat-store.ts (zustand/vanilla): activeConversationId, drafts
├─ infrastructure/
│  ├─ index.ts                  фабрики мережевих адаптерів; його імпортує composition root (не навпаки)
│  ├─ http/                     createChatHttpApi(http): ChatApiPort (над HttpClient, схеми з contracts)
│  ├─ realtime/                 createChatSocketChannel(channel): ChatRealtimePort
│  ├─ demo/                     index.ts + createDemoChatAdapter(): ChatApiPort & ChatRealtimePort (лише demo-збірка, MVP.md)
│  └─ query/                    createTanStackTimeline(queryClient): ConversationTimelinePort
└─ presentation/
   ├─ components/               ChatSurface (placement), ConversationList, MessageList, Composer
   ├─ hooks/                    useConversations, useConversation (TanStack Query над use cases)
   └─ context.ts                React-контекст модуля
```

| Файл / шар | Хто може імпортувати |
|---|---|
| `index.ts` | будь-який модуль, що має право залежати від chat (розділ 3.3), і `app/` |
| `chat.module.ts`, `infrastructure/index.ts` | **лише** `app/composition/**` (крім `adapters.demo.ts`) і тести модуля |
| `infrastructure/demo/index.ts` | **лише** `app/composition/adapters.demo.ts` і контрактні тести портів |
| `domain/`, `application/`, `presentation/` | лише файли самого модуля |

**Напрямок залежностей:** composition root (`app/composition/**`) імпортує модулі — їхні `index.ts`, фабрики `<m>.module.ts` і фабрики адаптерів — та зв'язує порти з реалізаціями. Жоден файл у `modules/**` (зокрема `<m>.module.ts` та будь-які адаптери в `infrastructure/**`) **не імпортує** `app/**`. Модуль отримує залежності лише параметрами своєї фабрики.

Для простих модулів (наприклад, `profile` на старті) достатньо `index.ts`, `application/` (порт + кілька use cases), `infrastructure/http/`, `presentation/`. `domain/` з'являється, коли з'являються правила.

### 2.2 Backend-модуль

```
apps/api/src/modules/chat/
├─ index.ts                     ПУБЛІЧНИЙ API: ChatModule (Nest), CHAT_FACADE + інтерфейс ChatFacade, типи подій
├─ chat.module.ts               локальний composition root: provide порт → useClass адаптер; exports: лише фасад
├─ domain/                      Conversation, Membership, MessagePolicy; без Nest, Prisma, Redis
├─ application/
│  ├─ ports/                    MessageRepository, ConversationRepository, SocialGraphPort, UserDirectoryPort,
│  │                            RealtimePublisher, EventPublisher, UnitOfWork, RateLimiter
│  ├─ use-cases/                SendMessage, EditMessage, DeleteMessage, React, MarkRead, CreateConversation…
│  └─ facade/                   ChatFacadeImpl
├─ infrastructure/
│  ├─ persistence/              Prisma-репозиторії (лише моделі chat.*)
│  ├─ modules/                  SocialGraphAdapter (→ SocialFacade), UserDirectoryAdapter (→ UsersFacade)
│  └─ realtime/                 SocketRealtimePublisher (через platform/realtime)
└─ inbound/
   ├─ http/                     ConversationsController, MessagesController
   └─ ws/                       ChatTypingHandler (typing.start)
```

## 3. Правила імпортів

Кожне правило має інструмент перевірки. Порушення ламає CI.

### 3.1 Глобальні правила

| # | Правило | Перевірка |
|---|---|---|
| G1 | `packages/**` ↛ `apps/**`, `tests/**` | dependency-cruiser |
| G2 | `apps/api/**` ↛ `apps/web/**`, `@riftroom/ui`, будь-які frontend-бібліотеки (react, vite…) | dependency-cruiser |
| G3 | `apps/web/**` ↛ `apps/api/**`, `@nestjs/*`, `@prisma/*`, `ioredis`, `bullmq` | dependency-cruiser |
| G4 | `@riftroom/contracts` залежить **лише** від `zod`; не імпортує React, NestJS, Prisma, DOM- чи Node-специфічні API | dependency-cruiser + `package.json` без інших dependencies |
| G5 | `@riftroom/ui` ↛ `@riftroom/contracts`, `apps/**`; залежить лише від react, radix, tailwind-утиліт, lucide і motion (Three.js видалено разом із розломом, Stage 4.6); без Node built-ins у браузерному коді | dependency-cruiser (allowlist) |
| G6 | Пакети імпортуються лише через поле `exports` (без `@riftroom/ui/src/...`) | `exports` + dependency-cruiser |
| G7 | Немає циклічних залежностей (між файлами, модулями, пакетами) | dependency-cruiser `no-circular` |
| G8 | Будь-який імпортований пакет оголошено в `package.json` свого workspace (без phantom dependencies) | dependency-cruiser `no-non-package-json` (+ npm linked strategy, якщо підтвердить спайк) |
| G9 | `storybook`, `@storybook/*`, `apps/storybook` не імпортуються жодним production-кодом | dependency-cruiser |
| G10 | Кожна залежність `@riftroom/*` резолвиться у workspace (захист від dependency confusion) | `scripts/check-workspace-deps` (перевіряє `package-lock.json`: `link: true`) |

### 3.2 Шари (frontend і backend)

| # | Правило | Перевірка |
|---|---|---|
| L1 | `**/domain/**` ↛ `application`, `infrastructure`, `presentation`, `inbound` | dependency-cruiser |
| L2 | `**/domain/**` ↛ будь-які npm-пакети, крім `import type` ідентифікаторів з `@riftroom/contracts` | dependency-cruiser (allowlist) |
| L3 | `**/application/**` ↛ `infrastructure`, `presentation`, `inbound` | dependency-cruiser |
| L4 | FE `**/application/**` ↛ npm-пакети, крім `zustand/vanilla` і `@riftroom/contracts` | dependency-cruiser (allowlist) |
| L5 | BE `**/application/**` ↛ npm-пакети, крім `@nestjs/common` (лише `Injectable`, `Inject`) і `@riftroom/contracts` | dependency-cruiser + oxlint `no-restricted-imports` (імена) |
| L6 | `**/presentation/**`, `**/inbound/**` ↛ `infrastructure` свого модуля | dependency-cruiser |
| L7 | Кожен адаптер у `infrastructure/**` — реалізація порту з `application/ports` у будь-якій формі: фабрика з явним типом результату (`createChatHttpApi(http): ChatApiPort`), об'єкт із `satisfies ChatApiPort` або клас з `implements ChatApiPort` (типово для Nest-провайдерів на backend). Форма вільна; **відповідність порту й напрямок залежностей — обов'язкові** | (1) typecheck: composition root (FE) / Nest-модуль (BE) присвоює адаптер змінній чи токену типу порту — невідповідність ламає збірку; (2) контрактні тести порту проганяються для кожного адаптера; (3) dependency-cruiser L3 / L6 / F3 / B5 — без змін. Перевірка через ts-morph — лише якщо (1)–(3) виявляться недостатніми |
| L8 | `zustand` (React-хуки), `@tanstack/react-query`, `react`, `react-router` — лише в `presentation/**` і `app/**` | dependency-cruiser |

### 3.3 Модулі frontend

| # | Правило | Перевірка |
|---|---|---|
| F1 | `modules/A/**` ↛ `modules/B/**`, крім `modules/B/index.ts` | dependency-cruiser |
| F2 | Дозволені залежності між модулями — лише з таблиці нижче | dependency-cruiser (allowlist) |
| F3 | Напрямок «composition root → модулі». (a) `modules/**` ↛ `app/**` — модулі, їхні фабрики й адаптери ніколи не імпортують composition root чи інші частини `app/`. (b) `modules/*/<m>.module.ts` і `modules/*/infrastructure/index.ts` можуть бути імпортовані **лише** з `app/composition/**` і тестів свого модуля; решта `app/` (router, providers, layout) та інші модулі використовують лише `modules/*/index.ts` | dependency-cruiser (два правила: `forbidden` для (a), `allowed`-обмеження шляху `from` для (b)) |
| F4 | `modules/**` ↛ `platform/**` (платформу передають через порти) | dependency-cruiser |
| F5 | `platform/**` ↛ `modules/**`, `app/**` | dependency-cruiser |
| F6 | `createRealtimeClient` і `createPlaybackModule` викликаються лише в `app/composition/**` і тестах; `createPlaybackEngine` — лише в `modules/playback/playback.module.ts` і тестах | `scripts/check-singletons` (пошук викликів) + runtime-guard у dev (друга спроба створення кидає помилку) |
| F7 | `modules/workspace/**` ↛ `modules/*` (workspace не знає модулів) | dependency-cruiser |
| F8 | `HTMLAudioElement` / `new Audio()` створюються лише в `modules/playback/infrastructure/drivers/**` | `check-singletons` |
| F9 | Demo-адаптери ([MVP.md](MVP.md)). (a) `modules/*/infrastructure/demo/**` можуть бути імпортовані **лише** з `app/composition/adapters.demo.ts` і контрактних тестів портів. (b) `modules/*/infrastructure/demo/**` ↛ `app/**` (окремий випадок F3a) і ↛ мережеві адаптери (`infrastructure/http`, `infrastructure/realtime`). (c) `adapters.demo.ts` підключається лише в demo-збірці (`vite build --mode demo` або `VITE_APP_MODE=demo`), тому demo-код відсутній у production-бандлі. (d) Кожен demo-адаптер проходить контрактні тести свого порту | (a), (b) — dependency-cruiser; (c) — CI-аналіз production-бандла (немає модулів з `infrastructure/demo`); (d) — Vitest, спільні набори контрактних тестів |

Дозволені залежності frontend-модулів (лише через `index.ts`):

| Модуль | Може залежати від |
|---|---|
| `auth` | — |
| `workspace` | — |
| `playback` | — |
| `social` | `auth` |
| `profile` | `auth`, `social` |
| `music` | `auth`, `playback` |
| `playlists` | `auth`, `music`, `playback`, `social` |
| `chat` | `auth`, `social`, `music` |
| `rooms` | `auth`, `playback`, `music`, `social` |
| `notifications` | `auth` |

### 3.4 Модулі backend

| # | Правило | Перевірка |
|---|---|---|
| B1 | `modules/A/**` ↛ `modules/B/**`, крім `modules/B/index.ts` | dependency-cruiser |
| B2 | Імпорт `modules/B/index.ts` дозволено лише з `modules/A/infrastructure/**` (адаптери до фасадів) і з `<A>.module.ts` (імпорт Nest-модуля); типи подій — також з `modules/A/application/**` | dependency-cruiser |
| B3 | Дозволені залежності між модулями — лише з графа [ARCHITECTURE.md §5.3](ARCHITECTURE.md#53-взаємодія-backend-модулів) | dependency-cruiser (allowlist) |
| B4 | `platform/**`, `shared/**` ↛ `modules/**` | dependency-cruiser |
| B5 | `PrismaService` і `@prisma/client` імпортуються лише в `modules/*/infrastructure/**` і `platform/database/**` | dependency-cruiser |
| B6 | Модуль звертається лише до Prisma-моделей своєї схеми | `scripts/check-prisma-boundaries` |
| B7 | `ioredis`, `bullmq`, `socket.io` (і `socket.io-adapter`, `@socket.io/*`) — лише в `platform/**` і `modules/*/infrastructure/**`, `modules/*/inbound/**` (для jobs/ws-декораторів) | dependency-cruiser |
| B8 | SMTP-клієнт `nodemailer` — лише в `platform/mail/**`; сам `platform/mail` — лише з `platform/mail/**` і `modules/*/infrastructure/**` | dependency-cruiser |

## 4. Приклади потоків use case

> Код нижче — **ілюстрація меж**, а не реалізація. Імена й сигнатури уточнюються на відповідних етапах.

### 4.1 Frontend: `sendMessage`

```ts
// modules/chat/application/ports/chat-api.port.ts
export interface ChatApiPort {
  sendMessage(input: { conversationId: ConversationId; clientMessageId: ClientMessageId; body: string }): Promise<ChatMessage>;
}

// modules/chat/application/use-cases/send-message.ts
export function makeSendMessage(deps: { api: ChatApiPort; timeline: ConversationTimelinePort; session: SessionPort; ids: IdGenerator }) {
  return async (conversationId: ConversationId, body: string) => {
    const draft = createOptimisticMessage({ conversationId, body, senderId: deps.session.currentUserId(), clientMessageId: deps.ids.next() }); // domain
    deps.timeline.insertOptimistic(draft);
    try {
      const saved = await deps.api.sendMessage({ conversationId, clientMessageId: draft.clientMessageId, body });
      deps.timeline.confirm(draft.clientMessageId, saved);   // злиття за clientMessageId (domain-правило)
    } catch (error) {
      deps.timeline.markFailed(draft.clientMessageId, toDomainError(error));
    }
  };
}

// modules/chat/application/use-cases/send-message.test.ts — fake-адаптери, без React і мережі
const timeline = createInMemoryTimeline();
const send = makeSendMessage({ api: fakeChatApi({ failWith: null }), timeline, session: fakeSession(USER), ids: sequentialIds() });
await send(CONVERSATION, 'привіт');
expect(timeline.messages(CONVERSATION)).toMatchObject([{ body: 'привіт', status: 'sent' }]);
```

Presentation (`useSendMessage`) лише викликає use case з контексту модуля; React-компонент не знає про HTTP.

### 4.2 Frontend: переміщення віджета

```ts
// modules/workspace/domain/layout.ts — чиста функція, інваріант «не в двох місцях» за побудовою
export function computeLayout(surface: ActiveSurface, dockables: readonly DockableId[]): WorkspaceLayout {
  const stage = surface.kind === 'dockable' ? surface.id : surface.kind === 'page' ? { page: surface.page } : null;
  const dock = dockables.filter((id) => !(surface.kind === 'dockable' && surface.id === id));
  return { stage, dock };
}

// modules/workspace/application/use-cases/open-in-stage.ts
export const makeOpenInStage = (nav: SurfaceNavigatorPort, registry: DockableRegistry) =>
  (id: DockableId) => nav.open(registry.get(id).stagePath());
```

### 4.3 Backend: `ExecutePlaybackCommand` у кімнаті

```ts
// modules/rooms/application/use-cases/execute-playback-command.ts
@Injectable()
export class ExecutePlaybackCommand {
  constructor(
    @Inject(ROOM_REPOSITORY) private readonly rooms: RoomRepository,
    @Inject(ROOM_PLAYBACK_STORE) private readonly playback: RoomPlaybackStore,
    @Inject(REALTIME_PUBLISHER) private readonly realtime: RealtimePublisher,
    @Inject(TRACK_END_SCHEDULER) private readonly scheduler: TrackEndScheduler,
  ) {}

  async execute(actor: UserId, roomId: RoomId, command: PlaybackCommand): Promise<RoomSnapshot> {
    const room = await this.rooms.getMembership(roomId, actor);         // порт → Prisma
    assertCanControl(room, actor, command);                               // domain: ControlPolicy
    const next = await this.playback.apply(roomId, command);              // порт → Redis Lua (атомарно, version+1, час Redis)
    await this.realtime.toRoom(roomId, 'room.snapshot', next);            // порт → Socket.IO
    await this.scheduler.scheduleTrackEnd(roomId, next);                  // порт → BullMQ (version-guard)
    return next;
  }
}
```

Unit-тест збирає use case з in-memory store, fake-годинником і recording publisher — без Redis і Nest-контейнера.

### 3.5 Стан перевірок (Stage 1 + UI tooling)

Правила реалізуються тоді, коли з'являється код, якого вони стосуються. Таблиця — фактичний стан гілки Stage 1; «ще ні» означає, що правило **не перевіряється**, а не що воно виконується. Для Stage 1 це очікувано, бо бізнес-модулів ще немає. **Обов'язок наступних етапів:** PR, що вперше додає відповідний код, реалізує правило, додає фікстуру-порушення в `scripts/tests/fixtures/arch/` і оновлює цю таблицю ([ROADMAP.md §6](ROADMAP.md#6-визначення-готово-для-будь-якої-задачі)).

| Правило | Стан | Де |
|---|---|---|
| G1, G2, G3, G4, G7, G8 | ✅ перевіряється | `.dependency-cruiser.cjs` |
| Заборона Module Federation, нерезолвлені імпорти | ✅ перевіряється | `.dependency-cruiser.cjs` (`no-module-federation`, `not-to-unresolvable`) |
| G6 | ✅ фізично: `exports` у `@riftroom/contracts` і `@riftroom/config` | `package.json` пакетів |
| G10, одна версія спільної залежності, заборона `workspace:` / `catalog:` | ✅ перевіряється | `scripts/check-workspace-deps.mjs` |
| L1, L2, L3, L6 | ✅ перевіряється (шаблони за шляхами `domain/`, `application/` …) | `.dependency-cruiser.cjs` |
| F1, F3a, F4, F5, B1, B4 | ✅ перевіряється | `.dependency-cruiser.cjs` |
| Навмисні порушення L1, L3, F1, F3a, F5, B1, G7 | ✅ тест доводить, що правило спрацьовує | `scripts/tests/architecture-rules.test.mjs` + `scripts/tests/fixtures/arch/` |
| G5 (`ui-not-to-apps-or-contracts`, `ui-npm-allowlist`, `ui-no-node-builtins`), G9 (`no-storybook-in-production`) | ✅ перевіряється | `.dependency-cruiser.cjs` |
| ~~Ізоляція 3D~~ (`ui-three-only-in-rift`, `ui-main-entry-not-to-rift`, `check-web-bundle.mjs`) | видалено в Stage 4.6 разом із розломом і Three.js (D-16); Three.js у `ui` тепер відхиляє `ui-npm-allowlist` (фікстура `to-three.ts`) | — |
| G6 для `ui` | ✅ фізично: `exports` без wildcard (`.`, `./motion`, `./styles.css`, `./tokens`) + unit-тест `packages/ui/src/exports.test.ts` | `package.json` пакета |
| Навмисні порушення G5, G9, (ui → apps / contracts / backend / не-allowlist npm, зокрема three / `node:fs` / Storybook; web → `apps/storybook`) | ✅ тест доводить, що правило спрацьовує | `scripts/tests/ui-architecture-rules.test.mjs` + `scripts/tests/fixtures/ui-arch/` |
| L8 (`web-react-only-in-app-and-presentation`: React, React Router, TanStack Query, React-хук Zustand лише в `app/**`, `main.tsx`, `modules/*/presentation/**`) | ✅ перевіряється + фікстури `scripts/tests/fixtures/web-arch/` (порушення в platform / shared / application / infrastructure, дозволене в presentation / app / `zustand/vanilla`) | `.dependency-cruiser.cjs`, `scripts/tests/web-architecture-rules.test.mjs` (Stage 4 PR A) |
| L4 (`web-application-npm-allowlist`), L7 (typecheck присвоєння в composition root + контрактні набори портів для кожного адаптера) | ✅ перевіряється з першим модулем `workspace` (Stage 4 PR B) | `.dependency-cruiser.cjs`, `modules/workspace/infrastructure/adapters.test.ts` |
| F2 (`web-module-allowlist-*` з таблиці §3.3, `web-unknown-module`), F3b (`web-module-factory-only-from-composition`, `web-module-factory-only-own-tests`), F7 (`workspace-not-to-modules`), F9a/b (`web-demo-adapters-*`), F9c (Vite-плагін `apps/web/tooling/forbid-demo-adapters.ts`) | ✅ перевіряється + фікстури порушень і дозволених імпортів у `scripts/tests/fixtures/web-arch/` (з PR D1 / D2 — також Chat → Workspace і Music → Workspace для F2) | `scripts/tests/web-architecture-rules.test.mjs`, `scripts/tests/forbid-demo-adapters.test.mjs` (Stage 4 PR B) |
| L5 (`api-application-npm-allowlist`: backend application ↛ npm і Node built-ins, крім `@nestjs/common` і `@riftroom/contracts`; імена — лише `Injectable`, `Inject` — oxlint `no-restricted-imports` в `apps/api/.oxlintrc.json`), B3 (`api-module-allowlist-<m>` за графом ARCHITECTURE §5.3, `api-unknown-module`), L7 для BE (typecheck фабрики порту в Nest-модулі + контрактний набір для кожного адаптера) | ✅ перевіряється з першим backend-модулем `users` + фікстури порушень і дозволених імпортів у `scripts/tests/fixtures/api-arch/` і `scripts/tests/fixtures/api-oxlint/` (Stage 5.5–5.6) | `.dependency-cruiser.cjs`, `scripts/tests/api-architecture-rules.test.mjs`, `scripts/tests/api-oxlint-rules.test.mjs`, `modules/users/tests/user-repository.contract.ts` |
| B2 (`api-module-index-only-from-adapters`: `index.ts` іншого модуля — лише з `modules/*/infrastructure/**` і `<m>.module.ts`; `api-module-index-in-application-types-only`: з `application/**` — лише `import type`) | ✅ перевіряється з першою міжмодульною залежністю `auth` → `users` + фікстури порушень (domain, application value-імпорт, inbound, tests) і дозволених імпортів (`rooms.module.ts`, тип події в application) у `scripts/tests/fixtures/api-arch/` (Stage 6.1–6.2) | `.dependency-cruiser.cjs`, `scripts/tests/api-architecture-rules.test.mjs` |
| F6 для realtime (`check-singletons`: `createRealtimeClient`, `createServerClock`, `createSocketIoSocket` — лише в `app/composition/**`, один виклик на файл; тести — фікстури `scripts/tests/fixtures/singletons/`) + dev-guard `SecondRealtimeClientError` | ✅ перевіряється (Stage 7, `npm run check:arch`) | `scripts/check-singletons.mjs`, `scripts/tests/singletons.test.mjs` |
| F6 для `PlaybackEngine` (`createPlaybackModule` — лише в `app/composition/**`, `createPlaybackEngine` — лише в `playback.module.ts`) + dev-guard `SecondPlaybackEngineError`; F8 (`new Audio()`, `<audio>` / `<video>`, `createElement('audio')` — лише в `modules/playback/infrastructure/drivers/**`, також для `packages/ui`) | ✅ перевіряється + фікстури `scripts/tests/fixtures/singletons/` (Stage 8) | `scripts/check-singletons.mjs`, `scripts/tests/singletons.test.mjs` |
| B5 (`api-prisma-only-in-database-or-infrastructure`: `prisma`, `@prisma/*`, `pg`, механізм транзакцій `nestjs-cls` / `@nestjs-cls/*` (з 5.3c), згенерований клієнт і сам `platform/database` — лише з `platform/database/**` і `modules/*/infrastructure/**`; application / domain / shared бачать лише ORM-нейтральний `shared/unit-of-work.ts`) | ✅ перевіряється + фікстури порушень і дозволених імпортів у `scripts/tests/fixtures/api-arch/` (Stage 5.3a, 5.3c) | `.dependency-cruiser.cjs`, `scripts/tests/api-architecture-rules.test.mjs` |
| B6 (`check-prisma-boundaries`: модуль використовує лише моделі свого файлу схеми — делегати, типи клієнта, згенеровані файли моделей, сирий SQL на чужу схему; код поза `modules/` — жодної; у `base.prisma` моделей немає, кожен файл названо за схемою datasource, `@@schema` збігається з файлом; з Stage 6.2 — relation між модулями лише як FK на довідкову сутність (`User`, `Track`) без каскадного видалення, з полями `fk_*`, які не може назвати жоден код) | ✅ перевіряється на справжній `apps/api/prisma/schema` у `check:arch` + позитивні й негативні фікстури `scripts/tests/fixtures/prisma-boundaries/` (Stage 5.5–5.6, перша модель `users.User`; Stage 6.2 — FK `auth → users`, `to-fk-*`, `to-real-fk-*`) | `scripts/check-prisma-boundaries.mjs`, `scripts/tests/prisma-boundaries.test.mjs` |
| B7 (`api-redis-client-only-in-platform-or-adapters`: `ioredis`, `@ioredis/*`, `bullmq`, `socket.io`, з Stage 7 також `socket.io-adapter` і `@socket.io/*` (зокрема `@socket.io/redis-adapter`) — лише з `platform/**`, `modules/*/infrastructure/**`, `modules/*/inbound/**`; `api-redis-module-only-from-redis-or-infrastructure`: сам `platform/redis` — лише з `platform/redis/**` і `modules/*/infrastructure/**`, явна активація як у B5; `platform/realtime` не імпортує `platform/redis` — брокер дає `modules/auth/infrastructure/realtime`) | ✅ перевіряється + фікстури порушень і дозволених імпортів у `scripts/tests/fixtures/api-arch/` (Stage 5.4; Stage 7 — `socket.io`, `@socket.io/redis-adapter`, `platform/realtime → platform/redis`) | `.dependency-cruiser.cjs`, `scripts/tests/api-architecture-rules.test.mjs` |
| B8 (`api-mailer-only-in-platform-mail`: `nodemailer` — лише з `platform/mail/**`; `api-mail-module-only-from-mail-or-infrastructure`: `platform/mail` — лише з `platform/mail/**` і `modules/*/infrastructure/**`, явна активація як у B5 / B7) | ✅ перевіряється + фікстури порушень і дозволених імпортів у `scripts/tests/fixtures/api-arch/` (Stage 6.3) | `.dependency-cruiser.cjs`, `scripts/tests/api-architecture-rules.test.mjs` |

Фактичні каталоги Stage 1: `apps/web/src/{app/{composition,foundation},platform/http}`, `apps/api/src/{platform/health}`, `packages/{contracts,config}`, `scripts/tests/fixtures/arch/` (навмисні порушення; не входять у жоден workspace, tsconfig чи збірку).

Stage 3 PR B: `packages/ui/src/components/{navigation,workspace,chat,music}` — лише презентаційні компоненти зі слотами, presentation DTO й callbacks; React Router, Zustand, TanStack Query, мережа й `HTMLAudioElement` у `ui` заборонені правилом `ui-npm-allowlist` (G5) і відсутні. Mock-дані — лише `apps/storybook/src/mocks/`.

Додано UI tooling ([UI_TOOLING.md](implementation/UI_TOOLING.md)): `packages/ui/{components.json,src/{tokens,styles,primitives,motion,rift,lib}}` (каталог `brand/` з'явиться з першим брендовим компонентом), `apps/storybook/{.storybook,src/stories}`, `scripts/tests/fixtures/ui-arch/`. `apps/web/src/styles.css` лише імпортує `@riftroom/ui/styles.css`. `apps/web/src/app/foundation/` — тимчасовий екран фундаменту (видалено в Stage 4 PR A). Каталоги `modules/` з'являться разом із першим модулем.

App Shell (D-15, PR 1/3): модуль `apps/web/src/modules/social/{domain,application/{ports,state,use-cases},infrastructure/demo,presentation,tests}` + `social.module.ts`, `index.ts` — фундамент стрічки (демо; `FeedPort`, контрактні тести); `AppAdapters.feedApi`; `app/workspace/preloadable.tsx` (поверхні без зайвого Suspense); `@riftroom/ui`: `FeedWidget`, App Shell у `WorkspaceFrame` / `NavigationSidebar`; legacy Rift вимкнено з App Shell, код збережено ([APP_SHELL.md](implementation/APP_SHELL.md)).

Social Feed UI (D-15, PR 2/3): у `social` додано `domain/{composer,friends}.ts`, порти `FriendsActivityPort` і `NowPlayingPort`, `friends-store`, `friends-use-cases`, `infrastructure/demo/demo-friends.ts`, `presentation/FriendsActivitySurface.tsx`; `AppAdapters.friendsApi`; `app/composition/now-playing.ts` (порт над Music у composition root — F2); слот `WorkspaceContextValue.panel`; `@riftroom/ui`: `PostComposer`, `FriendsActivity`, меню поста й пост-кімната у `FeedWidget` ([SOCIAL_MODULE.md](implementation/SOCIAL_MODULE.md)).

Chat & Music integration (D-15, PR 3/3): `@riftroom/ui` — `components/chat/ChatPage.tsx`, `components/music/{MusicPage,NowPlaying}.tsx`, оновлений `MusicMiniPlayer`; змінено лише presentation модулів (`ChatSurface`, `MusicSurface`, `now-playing.ts`, `copy.ts`) — domain / application без змін ([CHAT_MUSIC_PAGES.md](implementation/CHAT_MUSIC_PAGES.md)).

Stage 4.6 (Auth): модуль `apps/web/src/modules/auth/{domain,application/{ports,state,use-cases},infrastructure/demo,presentation/{screens},tests}` + `auth.module.ts`, `index.ts` — `AuthApiPort`, `DemoAuthAdapter` (контрактний набір `tests/auth-api.contract.ts`), екрани — lazy-чанк `loadAuthScreens`; `AppAdapters.authApi`, `AppDependencies.auth`; `app/composition/viewer.ts` (Auth → `ViewerPort` модуля `social`, нове `application/ports/viewer.port.ts`), `app/workspace/account.ts` (Auth → слот `WorkspaceAccount` модуля `workspace`; F7 — workspace Auth не імпортує); `@riftroom/ui` — `components/auth/{AuthLayout,PasswordInput,AuthMessages}.tsx`; `app/screens/auth/` видалено; фікстура F2 `scripts/tests/fixtures/web-arch/apps/web/src/modules/auth/application/to-chat.ts` (`web-module-allowlist-auth`); E2E `apps/web/e2e/auth{,.mobile}.spec.ts` ([AUTH_MODULE.md](implementation/AUTH_MODULE.md)).

Stage 5.3a (Prisma): `apps/api/{prisma.config.ts,prisma/{schema/base.prisma,migrations/}}`, `apps/api/src/platform/database/prisma-client.ts` (+ `generated/` — gitignored, `npm run db:generate`), `apps/api/src/platform/config/database-config.ts`, `apps/api/test/db/` (лише `npm run test:db` з реальною БД, CI `database.yml`), фікстури B5 `scripts/tests/fixtures/api-arch/`.

Stage 5.3b (Nest lifecycle): `apps/api/src/platform/database/{database.module.ts,prisma.service.ts}` — активація лише імпортом `DatabaseModule` з `modules/*/infrastructure` (B5, фікстура `scripts/tests/fixtures/api-arch/apps/api/src/app.module.ts`); `apps/api/test/{database.module,api-without-database.http}.test.ts`, `apps/api/test/db/prisma-nest-lifecycle.db.test.ts`.

Stage 5.3c (Unit of Work): `apps/api/src/shared/unit-of-work.ts` (перший файл backend shared kernel: контракт `UnitOfWork`, `UNIT_OF_WORK`, помилки), `apps/api/src/platform/database/{unit-of-work.module.ts,prisma-unit-of-work.ts,transactional-prisma.ts}`; `apps/api/test/unit-of-work.test.ts`, `apps/api/test/db/unit-of-work.db.test.ts` (тестова схема з унікальним на запуск ім'ям `riftroom_test_uow_<random>`: `CREATE SCHEMA` без `IF NOT EXISTS`, нічого не видаляється наперед, видаляється лише створена цим запуском).

Stage 5.4 (1/2, Redis і readiness): `apps/api/src/platform/redis/{redis-client,redis.service,redis.module,redis-readiness.probe}.ts`, `apps/api/src/platform/config/redis-config.ts`, `apps/api/src/platform/health/{readiness,readiness.service}.ts` (контролер — лише через `ReadinessService`), `apps/api/src/platform/database/postgres-readiness.probe.ts`; контракт `ReadinessResponse` у `packages/contracts/src/health.ts`; тести `apps/api/test/{redis-config,redis.module,readiness.service,health-ready.http}.test.ts`, `apps/api/test/db/redis-readiness.db.test.ts`, `apps/api/test/outage/` (лише CI, `vitest.outage.config.ts`); фікстури B7 у `scripts/tests/fixtures/api-arch/`.

Stage 5.4 (2/2, HTTP-фундамент): `apps/api/src/platform/http/{configure-http,security-headers,origin-guard,body-limits,api-exception.filter}.ts` (підключає `app.setup.ts`), `RIFTROOM_ALLOWED_ORIGINS` у `apps/api/src/platform/config/api-config.ts`; контракт `ErrorCode` / `ApiError` у `packages/contracts/src/error.ts`; тести `apps/api/test/http-foundation.http.test.ts`, `packages/contracts/test/error.test.ts`.

Stage 5.5–5.6 (перший backend-модуль і Testcontainers): `apps/api/prisma/schema/users.prisma`, міграція `20261204000000_users_first_model`, модуль `apps/api/src/modules/users/{domain,application/ports,infrastructure/persistence,tests}` + `users.module.ts`, `index.ts` — документований шаблон ([API_MODULE_TEMPLATE.md](implementation/API_MODULE_TEMPLATE.md)); `apps/api/src/platform/database/prisma-errors.ts`; Testcontainers-пресет `apps/api/test/containers/` і `vitest.containers.config.ts` (`*.int.test.ts`, лише `npm run test:containers`); інтеграційний тест адаптера лежить поруч з ним (`infrastructure/persistence/*.int.test.ts` — B5 дозволяє `platform/database` лише з `infrastructure`); тести модулів у `src/` не потрапляють у `dist` (`tsconfig.build.json`). `UsersModule` не імпортується в `AppModule` до Stage 6.

Stage 6.1–6.2 (акаунти, профілі, credentials, сесії — backend, внутрішньо): `apps/api/prisma/schema/auth.prisma`, міграції `20261204100000_users_account_profile` і `20261204110000_auth_credentials_sessions`; у `users` — `domain/{profile,privacy}.ts`, `application/facade/` (`UsersFacade`); модуль `apps/api/src/modules/auth/{domain,application/{ports,facade},infrastructure/{persistence,redis,security,modules},tests}` + `auth.module.ts`, `index.ts` (адаптер до `UsersFacade` — `infrastructure/modules/`, B2); `apps/api/src/shared/{clock,id-generator,session-validator}.ts`, `apps/api/src/platform/runtime/`, `apps/api/src/platform/http/session/` (`SessionGuard`, `@CurrentUser()`, cookie), `apps/api/src/platform/config/session-cookie-config.ts`; int-тести `users-{constraints,migration}.int.test.ts`, `auth/infrastructure/auth.int.test.ts`, `apps/api/test/containers/auth-users-foreign-keys.int.test.ts` (FK на рівні БД, поза модулями) і `sql-verdict.ts`; `migrateDeploy({ upTo })` у `apps/api/test/containers/preset.ts` ([USERS_AUTH_FOUNDATION.md](implementation/USERS_AUTH_FOUNDATION.md)). `AppModule` не імпортує ні `UsersModule`, ні `AuthModule`.

Stage 6.3 (реєстрація й підтвердження email — backend, opt-in): міграція `20261204120000_auth_email_tokens`; у `auth` — `domain/{common-passwords,chosen-password,email-token}.ts`, `application/{registration.service,registration-limits,registration-errors}.ts` і порти `email-token-repository`, `email-tokens`, `rate-limiter`, `verification-mailer`; `infrastructure/{persistence/prisma-email-token.repository,redis/redis-rate-limiter,security/bounded-password-hasher}.ts`, `infrastructure/mail/` (лист, фонова доставка), `inbound/http/registration.controller.ts`, `auth-http.module.ts`; `apps/api/src/platform/mail/` (B8), `platform/config/mail-config.ts`, `platform/http/{api-error.exception,error-codes,json-body.guard}.ts`, `platform/observability/event-log.module.ts`, `shared/event-log.ts`; int-тести `apps/api/test/containers/auth-{registration,email-tokens}.int.test.ts` і `startMailpit()` у `preset.ts` ([AUTH_REGISTRATION.md](implementation/AUTH_REGISTRATION.md)). `AppModule.forRoot` імпортує `AuthHttpModule` лише за `RIFTROOM_AUTH_HTTP=enabled`.

Stage 6.5 (відновлення пароля — backend, opt-in): міграція `20261206100000_auth_password_reset`. У `auth`: `application/{password-reset.service,password-reset-limits,password-reset-errors}.ts`, порт `password-reset-mailer`; `infrastructure/mail/{auth-mail-outbox,auth-mail.module,password-reset-message}.ts` (outbox 6.3 перейменовано: він доставляє всі листи `auth`); `inbound/http/password-reset.controller.ts`. Int-тести: `apps/api/test/containers/auth-password-reset{,-migration}.int.test.ts` ([AUTH_PASSWORD_RESET.md](implementation/AUTH_PASSWORD_RESET.md)).

Stage 6.6 (список і завершення сесій — backend, opt-in): у `auth` — `domain/device.ts`, `application/session-management.service.ts`, `inbound/http/sessions.controller.ts`; `SessionRepository.findActiveByUser` і `markRevoked(userId, …)`; `AuthHttpModule` прив’язує `SESSION_VALIDATOR` до `AuthFacadeService`. Int-тест `apps/api/test/containers/auth-sessions.int.test.ts` ([AUTH_SESSIONS.md](implementation/AUTH_SESSIONS.md)).

Stage 8 (справжнє відтворення, локальний opt-in): API — `modules/music/{domain,application,infrastructure/{persistence,storage,providers},inbound/{http,cli}}`, `src/music-import.ts` (команда імпорту), `tooling/music-fixtures.mjs`, `prisma/schema/music.prisma`. Web — `modules/playback/{domain,application,infrastructure/drivers}`, `modules/music/infrastructure/http`, `app/composition/music-session.ts`; UI — `packages/ui/src/components/music/MusicPlayerSections.tsx`. E2E — `apps/web/e2e-real/playback-real.spec.ts` ([PLAYBACK_MUSIC.md](implementation/PLAYBACK_MUSIC.md)).

Редизайн музики (2026-12-25, D-17): API — модуль `modules/playlists`, `prisma/schema/playlists.prisma`, міграції `20261225100000_music_covers_lyrics_recent` і `20261225110000_playlists`. Web — `modules/playlists/infrastructure/{demo,http}` (реалізує порт `PlaylistLibraryPort` модуля `music`), `modules/music/presentation/{MusicPage,Player,HomeView,LibraryView,panels,MusicDialogs}.tsx`, `modules/playback/{domain/sound.ts,application/sound-controller.ts,infrastructure/audio}`; Workspace — `ownsPage` і `rememberParam`. UI — `packages/ui/src/components/music/*` і `tokens/music.css`; `MusicPage.tsx` і `MusicPlayerSections.tsx` видалено. E2E — `e2e/music*.spec.ts`, `e2e-real/sound-real.spec.ts` ([MUSIC_REDESIGN.md](implementation/MUSIC_REDESIGN.md)).

Редизайн сайту (2026-12-25, D-18): UI — `packages/ui/src/components/shell/{AppBackdrop,AppBrand,glass}`, `tokens/glass.css` (був `music.css`), нові `WorkspaceFrame` і `NavigationSidebar`; `ChatWidget`, `MusicWidget`, `NowPlaying`, `WidgetPanel` видалено (частини чату — `components/chat/ChatParts.tsx`). Web — `modules/music/presentation/{MusicPlayer,MusicBackdrop,Note}.tsx`, `DockableSurface.Docked` замість `Mini` та `inContextPanel`; `tooling/local-music.ts`; демо-треки перенесено в тестові фікстури `src/test/demo` ([SITE_REDESIGN.md](implementation/SITE_REDESIGN.md), [LOCAL_MUSIC.md](implementation/LOCAL_MUSIC.md)).

Stage 6.7 (web auth на API, локальний opt-in): API — `application/session-state.service.ts`, `inbound/http/session-state.controller.ts`, `SessionsService.inspect`, `UserDirectory.findProfile`. Web — `modules/auth/infrastructure/http/` (HTTP-адаптер, лише з `app/composition/adapters.local-api.ts`), `domain/link-token.ts`, `presentation/screens/VerifyEmailScreen.tsx`, `platform/browser/tab-signals.ts`; `adapters.demo.ts` експортує `createDemoContentAdapters`. E2E з реальним API — `apps/web/e2e-real/` + `playwright.real.config.ts`, workflow `.github/workflows/web-auth-e2e.yml` ([WEB_AUTH.md](implementation/WEB_AUTH.md)).

Stage 4.6 (D-16, видалення розлому): `packages/ui/src/{rift,brand}/`, вхід `@riftroom/ui/rift-3d`, токени `rift-*`, слот `WorkspaceFrame.background`, Storybook `stories/rift/` і `RiftWebGL.stories.tsx`, `scripts/check-web-bundle.mjs`, правила `ui-three-only-in-rift` / `ui-main-entry-not-to-rift` і їхні фікстури, `layout.showRift` у `modules/workspace` — видалено; залежностей `three` / `@react-three/*` більше немає ([APP_SHELL.md §6](implementation/APP_SHELL.md#6-infinite-rift--видалено-stage-46-d-16)).

Stage 4 PR D2: модуль `apps/web/src/modules/music/{domain,application/{ports,state,use-cases},infrastructure/demo,presentation,tests}` + `music.module.ts`, `index.ts`; `FakePlaybackEngine` — демо-реалізація `PlaybackSessionPort` у `infrastructure/demo` (не PlaybackEngine, звуку немає); `AppAdapters` = `{ chatApi, musicApi, playbackSession, dispose }`; `app/demo/` і `app/workspace/{MusicSurface.tsx,workspace-copy.ts}` видалено. Модуля `playback` ще немає — F6 / F8 поки без коду для перевірки ([MUSIC_MODULE.md](implementation/MUSIC_MODULE.md)).

Stage 4 PR D1: модуль `apps/web/src/modules/chat/{domain,application/{ports,state,use-cases},infrastructure/demo,presentation,tests}` + `chat.module.ts`, `index.ts`; `app/composition/{adapters.ts,adapters.demo.ts}` (адаптери передаються в `createApp` явно); `app/workspace/{ChatSurface.tsx,chat-session.ts}` видалено (перенесено в модуль); `app/demo/workspace-preview.ts` — лише демо-дані Music. Із цільової структури §2.1 поки є лише `ChatApiPort` і demo-адаптер: realtime, сесія й TanStack Query — з backend ([CHAT_MODULE.md](implementation/CHAT_MODULE.md)).

Stage 4 PR C: `modules/workspace/presentation/SurfaceFrame.tsx` (прокрутка, позначення поверхні), `application/state/surface-memory.ts`; `app/workspace/chat-session.ts`, `app/demo/fake-playback-engine.ts`; Playwright E2E — `apps/web/{e2e,playwright.config.ts}`; спайк — `apps/storybook/src/stories/spikes/` ([STABLE_DOCKING.md](implementation/STABLE_DOCKING.md), [ADR-0006](decisions/0006-stable-docking.md)).

Stage 4 PR B: перший модуль `apps/web/src/modules/workspace/{domain,application/{ports,state,use-cases},infrastructure/{router,storage,memory},presentation,tests}` + `workspace.module.ts`, `index.ts`; поверхні Chat / Music — тимчасово `app/workspace/` (до 4.3); `app/screens/workspace` видалено. Тести domain і application модуля лежать у `tests/` модуля, бо правила L1–L3 перевіряють шляхи `domain/` і `application/` ([WORKSPACE_DOMAIN.md](implementation/WORKSPACE_DOMAIN.md)).

Stage 4 PR A: `apps/web/src/{app/{composition,providers,router,errors,demo,screens},platform/{http,storage},test}` — composition root, маршрути, межі помилок, екрани Workspace / Auth (presentation-only) / Not Found на `@riftroom/ui`; `app/screens` і `app/demo` тимчасові до модулів `workspace`, `auth`, `chat`, `music` ([WEB_FOUNDATION.md](implementation/WEB_FOUNDATION.md)).

## 5. Правила workspace-пакетів

| Правило | Значення |
|---|---|
| Іменування | застосунки й пакети — `@riftroom/<name>`: `@riftroom/web`, `@riftroom/api`, `@riftroom/storybook`, `@riftroom/contracts`, `@riftroom/ui`, `@riftroom/config`, `@riftroom/e2e`. Корінь — `riftroom` |
| Приватність | усі workspace-и `"private": true`, `"version": "0.0.0"` — нічого не публікується в npm |
| Внутрішні залежності | оголошуються як `"@riftroom/contracts": "*"` у `dependencies` споживача. npm лінкує workspace; синтаксис `workspace:*` **не використовується** (його не підтримує npm) |
| Захист від dependency confusion | рекомендовано зареєструвати npm-організацію `@riftroom` (відкрите рішення); CI-скрипт `check-workspace-deps` (G10) |
| Встановлення залежності | `npm install <pkg> --workspace @riftroom/web` (з кореня); dev-залежність — з `--save-dev` |
| Запуск скриптів | `npm run <script> --workspace @riftroom/api`; усі пакети — через Turborepo: `npm run build` → `turbo run build` |
| Новий пакет | лише коли з'являються **два** споживачі або вимога ізоляції (як `contracts` для FE+BE); оформлюється ADR, якщо змінює граф залежностей |
| `exports` | обов'язкове поле; без wildcard; глибокі імпорти неможливі |
| `type` | `"module"` (ESM) для всіх workspace-ів |
| Збірка `contracts` | `tsc -b` → `dist/` (ESM + `.d.ts`), бо його виконує Node (API). Власна умова `exports` `"@riftroom/source"` віддає `src/` для Vite, Vitest і frontend-typecheck |
| Збірка `ui` | без збірки: `exports` вказує на `src/` (споживачі — лише Vite-застосунки: web і Storybook). Коректність перевіряють `typecheck`, `test` пакета і production-збірки web і Storybook |
| Peer-залежності `ui` | `react`, `react-dom`, `tailwindcss` — peers (один екземпляр у застосунку). Опційні peers Three.js видалено в Stage 4.6 |
| Збірка `config` | JSON / JS-конфіги без збірки |
| Версії зовнішніх залежностей | однакова версія спільної залежності в усіх workspace-ах (React, TypeScript, Zod, Vitest…); перевіряє `scripts/check-workspace-deps` (npm не має catalog) |
| `overrides` | лише в кореневому `package.json`, лише для безпекових виправлень транзитивних залежностей або підтверджених конфліктів peer; кожен запис документується в [TECH_STACK.md](TECH_STACK.md#10-overrides) з датою перегляду |
| Install-скрипти | дозволяються явно через `allowScripts` кореневого `package.json` (npm 12) — перелік і обґрунтування в [TECH_STACK.md](TECH_STACK.md) |

## 6. Іменування файлів

| Що | Шаблон | Приклад |
|---|---|---|
| Порт | `<name>.port.ts`, інтерфейс `<Name>Port` (FE) / `<Name>` + токен `<NAME>` (BE) | `chat-api.port.ts` |
| Use case | FE: `make<Name>` фабрика; BE: клас `<VerbNoun>` | `send-message.ts`, `ExecutePlaybackCommand` |
| Адаптер | `<technology>-<name>.adapter.ts` / `*.repository.ts` | `prisma-message.repository.ts` |
| React-компонент | `PascalCase.tsx` | `ChatSurface.tsx` |
| Тест | поруч: `*.test.ts(x)`; інтеграційні BE — `*.int.test.ts` | `layout.test.ts` |
| Story | `apps/storybook/src/stories/<Name>.stories.tsx` | `Auth.stories.tsx` |
| shadcn-примітив | kebab-case, як генерує CLI (щоб `shadcn add --diff` порівнював із реєстром) | `packages/ui/src/primitives/button.tsx` |
