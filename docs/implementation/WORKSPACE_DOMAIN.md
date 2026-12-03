# Workspace Domain — реалізація (Stage 4, PR B)

> **Дата:** 2026-11-26 · **Гілка:** `feat/mvp-workspace-domain` → `mvp` · ROADMAP 4.2 (+ частина 4.3) · ADR-0003 · ARCHITECTURE §4.5, §7.3 · DESIGN §5.3 · PRODUCT WS-1…WS-8
> **Оновлення (Stage 4 PR C):** переміщення зберігає чернетки, пошук, стан Music і прокрутку; фокус переходить на заголовок модуля; рішення й спайк — [ADR-0006](../decisions/0006-stable-docking.md), [STABLE_DOCKING.md](STABLE_DOCKING.md). Розділ 12 (перший пункт) і розділ 13 цього документа виконано.
> **Оновлення (D-15 App Shell, 2026-12-02):** domain і application без змін; presentation показує Stage як головну область (на `/` — Головна-стрічка), Dock — як контекстну панель (лише модулі з `inContextPanel`) — [APP_SHELL.md](APP_SHELL.md).
> **Статус:** перший модуль frontend — `modules/workspace`. Stage 4 **не** завершено: стабільність екземплярів (portal host), анімації переходу, модулі Chat / Music, повний Auth — наступні PR. Stage 3 PR D не виконано.

## 1. Що з'явилось

- Модуль `apps/web/src/modules/workspace` — повний гексагон: domain → application → infrastructure → presentation.
- Маршрути `/chat`, `/chat/:conversationId`, `/music` поряд із `/`. Що в Stage, визначає **URL**: deep links, refresh і Back / Forward відновлюють компонування.
- Пункти рейки «Головна», «Чат», «Музика» стали справжніми посиланнями з `aria-current`. Кнопки «Відкрити … в головній області» / «Повернути … на бічну панель» віджетів працюють.
- Налаштування компонування (`LayoutPreferencesPort`) зберігаються через наявний `KeyValueStorage`.
- Перевіряються правила F2, F3b, F7, F9 (a, b, c), L4, L7 — з фікстурами порушень.

## 2. Структура модуля

```
modules/workspace/
  index.ts                         публічний API: типи, WorkspaceProvider, loadWorkspaceView (lazy),
                                   workspaceRoutePatterns, createSurfacePathValidator
  workspace.module.ts              createWorkspaceModule(ports) — лише composition root (F3b)
  domain/                          чистий TS, без npm
    dockable.ts                    DockableDefinition, createDockableRegistry (валідація конфігурації)
    surface.ts                     ActiveSurface, parseSurfacePath / surfacePath (URL ↔ surface)
    layout.ts                      WorkspaceLayout, computeLayout, defaultLayout, layoutViolations
    transitions.ts                 planOpen, planReturn
    preferences.ts                 LayoutPreferences v1, sanitizePreferences, rememberSurface
    result.ts                      Result<T, E>
  application/                     лише zustand/vanilla (L4)
    ports/                         SurfaceNavigatorPort, LayoutPreferencesPort
    state/workspace-store.ts       WorkspaceState (zustand/vanilla, поза React)
    use-cases/workspace-use-cases.ts
    workspace-api.ts               WorkspaceApi — що бачать presentation і app/
  infrastructure/
    index.ts                       фабрики адаптерів — лише composition root і тести модуля (F3b)
    router/                        createRouterSurfaceNavigator (React Router, структурний тип — без імпорту react-router)
    storage/                       createStorageLayoutPreferences (над KeyValueStorage застосунку)
    memory/                        in-memory навігатор з історією й in-memory preferences (тести)
    adapters.test.ts               контрактні тести портів для кожного адаптера (L7)
  presentation/
    context.ts                     DockableSurface / DockableSurfaceProps, WorkspaceContext
    WorkspaceProvider.tsx
    WorkspaceView.tsx              перенесений без редизайну WorkspaceScreen (PR A)
  tests/                           domain- і use-case-тести, спільні фікстури, контрактні набори
```

Тести domain і use cases лежать у `tests/`, а не поряд із кодом: правила L1–L3 перевіряють шляхи `domain/` і `application/`, а тест імпортує vitest та in-memory адаптери. Самі правила не послаблено.

## 3. Domain model

- **`DockableDefinition`** — `{ id, dockOrder, basePath, param? }`, наприклад `{ id: 'chat', dockOrder: 0, basePath: '/chat', param: 'conversationId' }`. Workspace бачить лише id, порядок і маршрут; що таке «чат», він не знає (F7). `createDockableRegistry` відкидає помилкову конфігурацію (дубль id чи шляху, зарезервовані `/login`, `/register`, неприпустимі імена) ще під час композиції.
- **`ActiveSurface`** (discriminated union):
  - `{ kind: 'empty' }` — `/`, порожній Stage (з D-15 — Головна, стрічка);
  - `{ kind: 'dockable', id, param }` — модуль у Stage з необов'язковим параметром маршруту (id розмови).
- **`WorkspaceLayout`** — серіалізовані дані без React: `{ stage, dock: DockSlot[] }` (прапорець `showRift` видалено разом із розломом, Stage 4.6). `DockSlot = { id, placement: 'dock-shared' | 'dock-full' }`.
- **`LayoutPreferences` v1** — `{ version: 1, lastParams: { [dockableId]: id } }`: лише останній параметр модуля, наприклад остання розмова. Жодних персональних даних, текстів чи секретів, лише непрозорі id формату `[A-Za-z0-9_-]{1,64}`.

## 4. `computeLayout` та інваріанти

`computeLayout(surface, registry) → Result<WorkspaceLayout, 'unknown-dockable' | 'invalid-param'>`

**Dock = усі dockable-модулі мінус той, що в Stage** (ADR-0003). Інваріанти тримаються **побудовою**:

1. Chat не може бути одночасно в Dock і Stage.
2. Music так само.
3. У Stage не більше одного модуля.
4. ~~Розлом (`showRift`) — рівно тоді, коли Stage порожній~~ — інваріант видалено разом із розломом (Stage 4.6, D-16).
5. Повернення в Dock не створює дубліката: у Dock завжди всі модулі, крім модуля зі Stage, у фіксованому порядку (Chat зверху).
6. Некоректні preferences не руйнують застосунок (§7).
7. URL, layout і active surface узгоджені: layout змінюється **лише** в `syncWithNavigation`, тобто як наслідок URL. Невалідний URL (`/chat/bad id`, `/chat/c1/x`, `/music/x`) → Not Found (loader маршруту), а не «застарілий» layout.
8. Переходи детерміновані: однаковий вхід — однаковий результат, без побічних ефектів.

Placement у Dock: два модулі → `dock-shared`, один → `dock-full` (DESIGN §5.2). `layoutViolations()` — виконуване формулювання всіх інваріантів. Тести проганяють його на всіх досяжних поверхнях і всіх послідовностях із трьох переходів; окремий тест доводить, що він справді ловить зламані layout-и.

## 5. Use cases (`createWorkspaceUseCases`)

| Use case | Що робить |
|---|---|
| `openInStage(id, param?)` | Chat чи Music у Stage (WS-2, WS-3, WS-4). Без параметра — там, де користувач зупинився (`lastParams`), інакше базовий маршрут. Той самий шлях не додає запису в історію |
| `returnToDock(id)` | WS-5: повертає модуль зі Stage в Dock, Stage стає порожнім. Модуль поза Stage → `not-in-stage` без навігації |
| `goHome()` | WS-1 |
| `restorePreferences()` | один раз на старті: читає, валідує, мігрує. Пошкоджене чи невідомої версії видаляє, невалідні записи відкидає. **URL не змінює** |
| `resetLayout()` | забуває preferences, показує стандартне компонування |
| `syncWithNavigation(path)` | URL → surface → layout; запам'ятовує параметр. На не-Workspace маршрутах (Auth, 404) зберігає останній валідний layout |
| `stagePath(id)` | куди веде «відкрити X» зараз (це й `href` пункту рейки) |

Use cases не знають React, роутера чи сховища — лише порти. Тестуються з in-memory адаптерами без браузера.

## 6. Порти й адаптери

| Порт | Адаптер у застосунку | Адаптер у тестах | Контрактні тести (L7) |
|---|---|---|---|
| `SurfaceNavigatorPort` (`currentPath`, `subscribe`, `navigate`) | `createRouterSurfaceNavigator(router)` над data router React Router (структурний тип `DataRouterLike`; повідомляє лише про зміну location) | `createMemorySurfaceNavigator` з історією (back / forward) | один набір для обох; React Router — через `createMemoryRouter` |
| `LayoutPreferencesPort` (`read → found / missing / corrupted / unavailable`, `write`, `clear`) | `createStorageLayoutPreferences(dependencies.storage)`: JSON під ключем `workspace.layout` (у Web Storage — `riftroom:workspace.layout`) | `createMemoryLayoutPreferences` | один набір для обох (+ пошкоджений JSON, сховище, що кидає) |

Composition root (`app/composition/create-app.ts`) присвоює адаптери змінним типу порту — невідповідність ламає `tsc` (L7, пункт 1).

## 7. Формат збереження

```json
{ "version": 1, "lastParams": { "chat": "c2" } }
```

| Ситуація | Поведінка |
|---|---|
| немає запису | defaults |
| пошкоджений JSON | defaults, запис видаляється |
| `version` ≠ 1 (майбутня, відсутня, рядок) | defaults, запис видаляється (міграцій ще немає: v1 — перша версія; новий формат додасть крок міграції в `sanitizePreferences`) |
| неправильна форма (`lastParams` — масив / null) | defaults, запис видаляється |
| невалідні записи (невідомий модуль, модуль без параметра, недопустимий id) | відкидаються поштучно, очищене значення перезаписується |
| сховище недоступне (заблоковано, приватний режим) | Workspace працює з defaults; запис ігнорується без винятків |

**URL — головний.** Preferences ніколи не змінюють URL під час deep link, refresh чи Back / Forward. Вони лише визначають, куди веде дія користувача без явної цілі: пункт «Чат» відкриває останню розмову (WS-8: URL + локальні налаштування).

## 8. Маршрути

| Шлях | Stage | Dock | Рейка (`aria-current`) |
|---|---|---|---|
| `/` | порожній (Головна) | Chat + Music (`dock-shared`) | Головна |
| `/chat` | Chat (без розмови) | Music (`dock-full`) | Чат |
| `/chat/:conversationId` | Chat з розмовою | Music (`dock-full`) | Чат |
| `/music` | Music | Chat (`dock-full`) | Музика |
| `/login`, `/register`, `*` | як у PR A | — | — |

- Шляхи маршрутів беруться з `DockableDefinition` (`workspaceRoutePatterns`) — одне джерело правди. Music-підмаршрутів не додано: документація їх ще не визначає.
- Workspace — один lazy layout-маршрут. Дочірні маршрути нічого не рендерять: layout походить зі стану модуля, а той — з URL.
- **Фокус і оголошення:** `RouteHandle.surface` групує маршрути однієї поверхні. Зміна поверхні переносить фокус на `<main>` (Stage) і оголошує «Чат відкрито в головній області» / «Музику відкрито в головній області» / «Головна область порожня…». Зміна розмови всередині відкритого чату фокус не забирає.
- Заголовок вкладки: «Чат · RIFTROOM», «Музика · RIFTROOM». Екрани помилок маршруту тепер теж задають заголовок.

## 9. Presentation

- `WorkspaceView` рендерить те, що обчислив модуль: Dock — з `layout.dock`, Stage — з `layout.stage`. Дії переміщення викликають use cases.
- Поверхні модулів — `DockableSurface` (`label`, `icon`, `dockSize`, `Surface`, `Mini?`). Їх реєструє застосунок (`app/workspace/dockables.tsx`); Workspace передає лише `placement`, `param`, `onOpenInStage`, `onReturnToDock`.
- Поки модулів Chat і Music немає, їхні поверхні — `app/workspace/ChatSurface.tsx` і `MusicSurface.tsx` над демо-даними (lazy). *(Оновлено в Stage 4 PR D1 / D2: Chat і Music — модулі `modules/chat`, `modules/music`; їхні поверхні реєструються з `index.ts` модулів — [CHAT_MODULE.md](CHAT_MODULE.md), [MUSIC_MODULE.md](MUSIC_MODULE.md).)* Вибір розмови відкриває її в Stage. «Відтворення» — лише стан інтерфейсу, без звуку; він живе поза React (`zustand/vanilla`), тож переживає переміщення.
- **Переміщення — звичайний повторний рендер в інший контейнер: модуль перемонтовується.** Збереження екземплярів, прокрутки й незбереженого тексту в полі введення **не заявляється** — це спайк PR C.

## 10. Правила залежностей (`.dependency-cruiser.cjs`)

| Правило | Реалізація | Фікстури (`scripts/tests/fixtures/web-arch`) |
|---|---|---|
| **F2** | `web-module-allowlist-<module>`: правила генеруються з таблиці PROJECT_STRUCTURE §3.3; `web-unknown-module` — модуль поза таблицею не залежить ні від кого | social → rooms (порушення), chat → auth / music (дозволено), radio → music (невідомий модуль) |
| **F7** | `workspace-not-to-modules` | workspace → chat |
| **F3b** | `web-module-factory-only-from-composition`, `web-module-factory-only-own-tests` | router → `chat.module` (порушення), composition → factory / infrastructure index (дозволено), чужий тест → factory (порушення) |
| **F9a/b** | `web-demo-adapters-only-from-adapters-demo`, `web-demo-adapters-not-to-app-or-network` | demo → http / app (порушення), `adapters.demo.ts` → demo (дозволено) |
| **F9c** | Vite-плагін `apps/web/tooling/forbid-demo-adapters.ts`: production-збірка без `VITE_APP_MODE=demo` падає, якщо завантажує `modules/*/infrastructure/demo/**` | `scripts/tests/forbid-demo-adapters.test.mjs` |
| **L4** | `web-application-npm-allowlist`: лише `zustand/vanilla` і `@riftroom/contracts` | lodash, react-router в application (порушення), zustand/vanilla, contracts (дозволено) |
| **L7** | typecheck присвоєння в composition root + контрактні набори портів для кожного адаптера | `modules/workspace/infrastructure/adapters.test.ts` |
| L8 (PR A) | виправлено регулярний вираз: `zustand/vanilla` резолвиться в `zustand/esm/vanilla.*` | — |

Стара фікстура F1 (`rooms → chat`) порушувала тепер перевірюване F2. Її переведено на дозволену пару `rooms → music`, тож вона й далі перевіряє саме F1.

## 11. Тести

- **Unit, domain (`tests/domain.test.ts`):**
  - registry і валідація конфігурації;
  - URL ↔ surface: валідні й невалідні шляхи, round-trip;
  - WS-1 / WS-2 / WS-3, відмова на неможливих surface, детермінованість і серіалізованість;
  - інваріанти на всіх послідовностях переходів, а також перевірка самого перевіряльника;
  - `planOpen` / `planReturn`;
  - preferences: валідні дані, поштучне відкидання, 10 варіантів пошкоджених / чужих / невідомої версії, `rememberSurface`.
- **Application (`tests/use-cases.test.ts`, in-memory адаптери):**
  - deep link;
  - WS-2 → WS-4 → WS-5;
  - повернення з Chat і з Music, `not-in-stage`;
  - Back / Forward;
  - повторне відкриття останньої розмови без зміни URL;
  - без дубля історії, невалідні відкриття;
  - не-Workspace маршрути;
  - пошкоджені preferences / невідома версія / відкинуті записи / недоступне сховище;
  - reset, home, dispose.
- **Контракти портів (`infrastructure/adapters.test.ts`):** обидва порти × обидва адаптери, плюс режими відмов сховища.
- **Integration (`app/workspace.integration.test.tsx`):**
  - `/`, `/chat/c1` (deep link), `/music`;
  - невалідні шляхи → Not Found;
  - `/login`;
  - Chat → Music → повернення: URL, layout, фокус, оголошення;
  - вибір розмови без перенесення фокусу;
  - Back / Forward;
  - Tab до пункту «Чат» + Enter;
  - reload зі збереженою розмовою;
  - пошкоджені preferences;
  - кожен модуль рівно один раз у доступному дереві (WS-6).
- Ручна перевірка в Chrome (без збереження зображень): ті самі сценарії з реальною історією браузера, 1440×900 і 390×844 без горизонтального overflow.
- **Playwright E2E не додано:** це окремий тестовий стек і CI-крок, а браузерні сценарії вже покривають integration-тести з memory history і Storybook-тести в Chrome. Залишається окремою задачею (ROADMAP Stage 4, «Тести й CI»).

## 12. Відомі обмеження

- Модуль перемонтовується при переміщенні Dock ↔ Stage; незбережений текст у полі повідомлення й позиція прокрутки губляться. Демо-стан плеєра зберігається, бо живе поза React.
- Chat і Music — ще не модулі. Їхні поверхні й демо-дані — в `app/` до 4.3; demo-адаптерів портів (F9) поки немає, тож F9c перевіряє порожню множину.
- Невідомий, але валідний за форматом id розмови (`/chat/zzz`) показує Chat без активної розмови: знати, які розмови існують, — справа модуля Chat (з PR D1 — domain `findConversation`).
- Розділи WS-7 (кімнати, профіль, налаштування) і `page`-поверхні — пізніше. Модель розширюється новим варіантом `ActiveSurface`.
- Планшетна композиція (DESIGN §7, 768–1023px) і мобільна (D-9) — за наявним UI, без нових рішень.
- Radix `ScrollArea` вставляє `<style>` — Stage 3 PR D.

## 13. PR C (не почато; потрібен дозвіл власника)

1. **Спайк A-2 / D-8:** стабільні екземпляри модулів (portal host / reverse portal) проти «лише винесений стан»; View Transitions проти FLIP. Виміряти збереження фокусу, прокрутки, полів, a11y-дерево, 60 fps, reduced motion.
2. **ADR-0006** — за результатами спайку, без заздалегідь визначеного висновку.
3. Фіктивний «engine-лічильник» поза React як доказ інваріанту безперервності (критерій ROADMAP 4).
4. Переміщення з клавіатури (4.5): фокус на заголовок модуля в новому місці, `aria-live`, «Назад».
5. Playwright E2E для трьох станів, перемикання, deep link, back / forward, reduced motion — якщо PR C додає браузерний стек.
