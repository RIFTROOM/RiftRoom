# Модуль Chat — фундамент (Stage 4, PR D1)

> **Дата:** 2026-11-26 · **Гілка:** `feat/mvp-chat-module` → `mvp` · ROADMAP 4.3 (Chat) · PROJECT_STRUCTURE §2.1, §3.3 · ADR-0003, [ADR-0006](../decisions/0006-stable-docking.md) · [MVP.md](../MVP.md) §4
> **Статус:** Chat — повноцінний frontend-модуль `apps/web/src/modules/chat/` на **демо-адаптері**: дані лише в пам'яті цього браузера, нічого не надсилається, **це не realtime** і не серверний чат. Stage 4 **не** завершено: модуль Music, Auth (4.6), адаптивність за D-9 (4.7) лишаються. Stage 3 PR D не виконано.

> **D-15, redesign 3/3:** у головній області Chat тепер — сторінка `ChatPage` (дві колонки, на телефоні по одній, стани, чесне «Надіслати — незабаром»); змінено лише presentation — [CHAT_MUSIC_PAGES.md §2](CHAT_MUSIC_PAGES.md#2-chat).

## 1. Що змінилося

Тимчасова реалізація Chat з `app/workspace/` (PR B–C) перенесена в модуль за шаблоном гексагона. Вигляд, три `placement`, список, пошук, чернетки, повідомлення, кнопки й доступність — без змін; `@riftroom/ui` `ChatWidget` використовується як був, нового віджета немає.

| Було | Стало |
|---|---|
| `app/workspace/ChatSurface.tsx` | `modules/chat/presentation/ChatSurface.tsx` (`git mv`) |
| `app/workspace/chat-session.ts` (`ChatSession`: чернетки + пошук) | `modules/chat/application/state/chat-store.ts` + `use-cases/chat-use-cases.ts` |
| `chatLabels` у `app/workspace/workspace-copy.ts` | `modules/chat/presentation/copy.ts` |
| розмови й повідомлення в `app/demo/workspace-preview.ts` | `modules/chat/infrastructure/demo/demo-conversations.ts` за `ChatApiPort` |
| `AppDependencies.chatSession` | `AppDependencies.chat: ChatModuleApi` |

`app/demo/workspace-preview.ts` тепер містить лише демо-дані Music; `app/workspace/MusicSurface.tsx` не змінювався.

## 2. Структура

```
apps/web/src/modules/chat/
├─ index.ts                       публічний API: типи, ChatProvider, loadChatSurface (lazy)
├─ chat.module.ts                 createChatModule({ api }) → { store, useCases, dispose } (лише composition root, F3b)
├─ domain/                        чистий TS: без React, Zustand, Router, HTTP і Workspace
│  ├─ ids.ts                      ConversationId, MessageId (branded, валідація)
│  ├─ conversation.ts             Conversation, createConversation, findConversation, searchConversations
│  ├─ message.ts                  Message, createMessage
│  ├─ draft.ts                    Drafts, draftKey, withDraft, draftOf (окремий слот «без розмови»)
│  └─ result.ts                   Result / ok / fail
├─ application/
│  ├─ ports/chat-api.port.ts      ChatApiPort
│  ├─ state/chat-store.ts         ChatState (zustand/vanilla)
│  ├─ use-cases/chat-use-cases.ts loadConversations, openConversation, setDraft, setSearch, dispose
│  └─ chat-api.ts                 ChatModuleApi — що бачать presentation і app
├─ infrastructure/demo/           createDemoChatApi(): ChatApiPort (лише demo-збірка, F9)
├─ presentation/                  ChatSurface, ChatProvider, context.ts, copy.ts
└─ tests/                         domain, use cases, контракт порту + demo-адаптер
```

## 3. Domain

- **`ConversationId`, `MessageId`** — branded-рядки, валідуються один раз на межі (URL, адаптер): алфавіт `[A-Za-z0-9_-]{1,64}`, той самий, що в параметрі маршруту Workspace.
- **`Conversation`** (`id`, `title`, `preview`, `lastActivityLabel`, `unreadCount`) і **`Message`** (`id`, `conversationId`, `authorName`, `own`, `text`, `sentAtLabel`). Мітки часу вже відформатовані: годинника й серверного часу в демо немає.
- **Правила вибору:** `findConversation(list, rawId)` повертає розмову або `undefined`, якщо параметра немає, він невалідний або такої розмови немає. Тоді Chat показує «Оберіть розмову ліворуч».
- **Пошук:** `searchConversations(list, query)` шукає за назвою або останнім повідомленням, без урахування регістру (`uk`) і пробілів на краях. Порожній запит повертає той самий масив.
- **Чернетки:** окремо для кожного `ConversationId`. Композитор без розмови має свій слот `:none` поза алфавітом id, тож жодна розмова його не займе. Порожня чернетка видаляється.

## 4. Application

**`ChatApiPort`**:

```ts
interface ChatApiPort {
  listConversations(): Promise<readonly Conversation[]>;
  listMessages(conversationId: ConversationId): Promise<readonly Message[]>;
}
```

**`ChatRealtimePort` не додано.** Realtime у цьому PR немає, тож порт без споживача й адаптера був би порожньою абстракцією. Він з'явиться з першим use case, що його потребує (вхідні повідомлення, Socket.IO).

**Стан** (`ChatState`, `zustand/vanilla`, правило L4) — поза React (ADR-0006):
- `conversations` + `conversationsStatus`;
- `messages` і `messagesStatus` за розмовою (кеш);
- `drafts`;
- `search`.

**Активної розмови в стані немає:** це URL (`/chat/:conversationId`), яким керує Workspace.

**Use cases:**

| Use case | Поведінка |
|---|---|
| `loadConversations()` | один запит; паралельні виклики ділять його; повтор лише після помилки (`error`) |
| `openConversation(rawId)` | знаходить розмову й довантажує її повідомлення один раз (далі — кеш); deep link, що прийшов раніше за список, чекає на список; невідома розмова — без звернення до порту |
| `setDraft(rawId, text)` | чернетка цієї розмови; невідомий id — слот «без розмови» |
| `setSearch(text)` | текст пошуку як введено (фільтрує domain-правило у view) |
| `dispose()` | пізні відповіді порту відкидаються |

**Фабрика** `createChatModule({ api })` створює сховище й use cases і одразу починає завантажувати список. Її викликає лише composition root (F3b), один раз на застосунок.

## 5. Infrastructure: demo-адаптер і контрактні тести

- `createDemoChatApi()` — демо-дані (4 розмови, 10 повідомлень у `c1`). Вони проходять ті самі domain-фабрики, що й дані майбутнього HTTP-адаптера, і повертаються копіями (`structuredClone`). Невідома розмова — `[]`.
- **`tests/chat-api.contract.ts`** — `describeChatApiContract(name, create)`, набір, придатний для будь-якого адаптера `ChatApiPort`. Він перевіряє:
  - валідні й унікальні id;
  - непорожні назви;
  - повідомлення належать своїй розмові;
  - невідома розмова дає `[]` без винятку;
  - результати — копії.

  Майбутній HTTP-адаптер підключає той самий набір одним рядком (F9d).

## 6. Інтеграція з Workspace (через composition root)

```
main.tsx ──▶ createApp(config, { adapters: createDemoAdapters() })
                 │  app/composition/adapters.demo.ts ──▶ modules/chat/infrastructure/demo (F9a)
                 ├─ createChatModule({ api: chatApi })      chatApi: ChatApiPort (типізовано, L7)
                 ├─ AppDependencies.chat ──▶ ChatProvider   (AppProviders)
                 └─ app/workspace/dockables.tsx: DockableSurface.Surface = lazy(loadChatSurface)
```

- **`adapters` у `createApp` обов'язкові, типового значення немає.** Production-композиція не може отримати демо-інфраструктуру випадково: її явно обирає `main.tsx` (і тести). Production-збірка, що не є демо, відхиляє будь-який `infrastructure/demo` (F9c). Тому веб-збірка тепер явна: `vite build --mode demo`.
- **Workspace не імпортує Chat (F7), Chat не імпортує Workspace (F2).** `ChatSurfaceProps` структурно збігається з `DockableSurfaceProps`, а з'єднує їх `dockables.tsx` в `app/`. Додано фікстуру порушення `modules/chat/presentation/to-workspace.ts`.
- **Маршрути без змін:** `/`, `/chat`, `/chat/:conversationId`, `/music`. Stage визначає URL; `computeLayout` не змінювався.
- **`app.dispose()`** зупиняє модуль Chat разом із Workspace, рушієм і роутером.

## 7. Гарантії ADR-0006 — як вони виконуються тепер

| Гарантія | Механізм | Тест |
|---|---|---|
| Чернетка переживає переміщення | `ChatState.drafts` поза React | `stable-docking.test.tsx`, E2E «keeps the Chat draft» |
| Чернетки ізольовані за `conversationId` | domain `withDraft` / `draftKey` | domain, use cases, `chat.integration.test.tsx`, E2E «Chat module…» |
| Пошук зберігається й фільтрує | `ChatState.search` + `searchConversations` | `stable-docking.test.tsx`, `chat.integration.test.tsx`, E2E |
| Back / Forward | URL — джерело правди | `chat.integration.test.tsx` (з чернетками), E2E |
| Немає дубліката Chat | один модуль на застосунок; Workspace рендерить поверхню один раз | integration, E2E `expectEachModuleOnce` |
| Прокрутка | `SurfaceFrame` + `SurfaceMemory` (див. нижче) | E2E «restores the scroll position» |
| Фокус і `aria-live` | без змін (Workspace) | `stable-docking.test.tsx`, E2E |
| Cleanup | `app.dispose()` → `chat.dispose()`; модуль не має підписок і таймерів | `create-app.test.ts`, use cases |
| Переміщення Chat не впливає на Music | окремі сховища; Chat не торкається `FakePlaybackEngine` | `chat.integration.test.tsx` (ізоляція в обидва боки) |

**Виправлення прокрутки.** Тепер повідомлення приходять через порт асинхронно, тож область повідомлень з'являється **після** монтування поверхні. `SurfaceFrame` раніше підписувався лише на області, що вже були в DOM, і E2E це виявив. Тепер він:
- записує прокрутку одним capture-слухачем `scroll` на корені поверхні;
- відновлює області, що з'являються пізніше (`MutationObserver`).

Ключ (`модуль:параметр:назва-області`) і обмежений LRU не змінилися.

**Нова поведінка:** пошук справді фільтрує список (раніше текст лише зберігався).

## 8. Перевірки

- **Unit (web): 172** (+55). Domain (`tests/domain.test.ts`), use cases (`tests/use-cases.test.ts`), контракт порту на demo-адаптері, `create-app.test.ts` (модуль зв'язано з переданим адаптером, `dispose` відкидає пізні відповіді) і `app/chat.integration.test.tsx`:
  - відкриття з Dock і повернення;
  - `/chat/c1`, `/chat/c2` (кожна розмова завантажується один раз);
  - Back / Forward з чернетками;
  - невідома розмова;
  - пошук;
  - перезавантаження;
  - ізоляція від Music.
- **E2E (Playwright): 15.** Нова перевірка: чернетки окремо для `c1` / `c2` з Back / Forward, фільтр пошуку, `/chat/zzz` без вибраної розмови. Перевірку прокрутки оновлено: вона чекає на останнє повідомлення, без `waitForTimeout`.
- **Архітектура:** dependency-cruiser — 0 порушень; тести правил із фікстурами (F2 Chat → Workspace — нова фікстура порушення).

## 9. Обмеження

- **Демо, не realtime.** Даних сервера, інших користувачів і надсилання немає. Кнопка «Надіслати» нічого не робить (як і до цього PR); надсилання — окремий use case.
- **Чернетки й кеш повідомлень живуть у пам'яті** й не переживають перезавантаження сторінки (ADR-0006). Після перезавантаження deep link завантажує дані знову.
- **Демо-адаптери підключаються статично** в `main.tsx`; єдина збірка — демо (`--mode demo`). MVP.md §4 п. 8 передбачає вибір набору адаптерів за конфігурацією збірки (динамічний імпорт). Це з'явиться разом із першим HTTP-адаптером: до того іншого набору немає, і production-збірка без демо падає на F9c, а не мовчки підключає демо.
- `ChatRealtimePort`, сесія користувача (`SessionPort`), TanStack Query (`ConversationTimelinePort`) з цільової структури PROJECT_STRUCTURE §2.1 — пізніше, з backend.
- **Music поки не модуль:** `app/workspace/MusicSurface.tsx` над `app/demo/workspace-preview.ts` і `FakePlaybackEngine`. *(Виконано в PR D2 — [MUSIC_MODULE.md](MUSIC_MODULE.md).)*

## 10. Готовність до наступного PR

- Модуль Chat ізольовано за портом. HTTP-адаптер (Stage 5+) реалізує `ChatApiPort`, проходить `describeChatApiContract` і підключається в composition root без змін у domain, application і presentation.
- Шаблон модуля, що стоїть у Dock (фабрика, провайдер, lazy-поверхня з `index.ts`, demo-адаптер через `adapters.demo.ts`), готовий для Music.
- Наступний PR не розпочато; потрібен дозвіл власника.
