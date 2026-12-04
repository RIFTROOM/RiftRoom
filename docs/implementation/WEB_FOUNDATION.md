# Web Foundation — реалізація (Stage 4, PR A)

> **Дата:** 2026-11-25 · **Гілка:** `feat/mvp-web-app-foundation` → `mvp` · ROADMAP 4.1 · ARCHITECTURE §4.5–4.7 · ADR-0001, ADR-0003
> **Оновлення (Stage 4 PR B):** `app/screens/workspace/WorkspaceScreen` перенесено в `modules/workspace/presentation/WorkspaceView`; маршрути `/chat`, `/chat/:conversationId`, `/music`; точки розширення §9 реалізовано — [WORKSPACE_DOMAIN.md](WORKSPACE_DOMAIN.md).
> **Статус:** фундамент застосунку. Stage 4 **не** завершено: `computeLayout`, переміщення віджетів, повний Auth UX — наступні PR.

## 1. Що змінилось

`apps/web` перестав бути демонстраційним екраном фундаменту (`app/foundation/` видалено) і став оболонкою RIFTROOM: справжній Workspace із компонентів `@riftroom/ui`, маршрутизація React Router (data mode), composition root з типізованими залежностями, межі помилок, lazy-маршрути. Бекенд не підключено: застосунок нікуди не звертається по мережі.

## 2. Структура `apps/web/src`

```
main.tsx                      createApp(readAppConfig(env)) один раз → <AppRoot app>; HMR → dispose()
vite-env.d.ts                 типи build-змінних (VITE_API_BASE_URL)
app/
  AppRoot.tsx                 AppErrorBoundary → AppProviders → RouterProvider
  composition/
    create-app.ts             COMPOSITION ROOT: platform-сервіси, залежності, роутер, dispose()
    app-config.ts             AppConfig + readAppConfig (лише несекретні build-змінні)
    dependencies.ts           AppDependencies — типізований контракт того, що отримує React-дерево
  providers/
    AppProviders.tsx          передає в React лише створене composition root
    dependencies-context.ts   DependenciesContext + useAppDependencies()
  router/
    routes.tsx                createAppRoutes(): дерево маршрутів (усі екрани lazy)
    create-app-router.ts      browser / memory (тести, deep links)
    RootRoute.tsx             <Outlet/>, document.title, фокус і оголошення після навігації
    RouteErrorScreen.tsx      ErrorBoundary дерева маршрутів (404 / помилка чанка / рендеру)
    RouteFallback.tsx         HydrateFallback першого lazy-екрана
    route-handle.ts           handle маршруту: { title }
  errors/AppErrorBoundary.tsx межа помилок над роутером
  demo/workspace-preview.ts   демо-дані Dock (in-memory), до модулів Chat / Music
  screens/
    workspace/                WorkspaceScreen (маршрут /), workspace-copy.ts (UA-тексти)
    auth/                     AuthScreen, LoginScreen, RegisterScreen (presentation-only)
    status/                   StatusScreen, NotFoundScreen
platform/
  http/                       http-client.ts (+ signal), in-memory-fetch.ts
  storage/                    key-value-storage.ts (Web Storage з in-memory запасом, memory)
test/setup.ts                 jsdom: ResizeObserver, pointer capture, scrollIntoView
```

Каталогів `modules/` ще немає: перший модуль (`workspace`) — Stage 4 PR B. Екрани тимчасово лежать в `app/screens/`; Workspace переїде в `modules/workspace/presentation`, Auth — у `modules/auth` (4.6).

## 3. Application composition

- **`createApp(config, { overrides, history })`** викликається один раз у `main.tsx`, поза React-деревом. Створює `HttpClient` (з `AbortSignal` життя застосунку), `KeyValueStorage`, API-функції, демо-дані й роутер. Повертає `{ dependencies, router, dispose }`.
- **DI через композицію, без контейнера** (ADR-0001): `overrides: Partial<AppDependencies>` підміняє будь-яку залежність (тести, in-memory запуск). Відповідність типам перевіряє `tsc`.
- **Без глобального store.** React отримує лише `AppDependencies` через `AppProviders`; стан екрана — локальний (`useState`).
- **Життєвий цикл:** провайдери не створюють сервісів (перемонтування не дублює клієнтів). `dispose()` зупиняє роутер і перериває запити; ідемпотентний; викликається при HMR.
- **Межі помилок:** `RouteErrorScreen` (усередині роутера: 404, помилка завантаження чанка, рендеру) і `AppErrorBoundary` (над роутером). Користувач бачить екран із «Перезавантажити» / «На головну», а не порожню сторінку.

## 4. Маршрути

| Шлях | Екран | Примітка |
|---|---|---|
| `/` | `WorkspaceScreen` | Workspace: Header A, рейка, Dock (Chat + Music, демо-дані), порожній Stage з Infinite Rift (з D-15 — стрічка; розлом видалено в Stage 4.6), мініплеєр на mobile |
| `/login` | `LoginScreen` | presentation-only: відправлення лише повідомляє, що обліковий запис ще не підключено. **Stage 4.6:** замінено модулем `auth` — `/login`, `/register`, `/verify`, `/forgot-password`, `/reset-password`, `/account` ([AUTH_MODULE.md](AUTH_MODULE.md)) |
| `/register` | `RegisterScreen` | так само |
| `*` | `NotFoundScreen` | показує адресу й посилання до Workspace |

- **Lazy:** кожен екран — `lazy: { Component }`; у стартовому чанку лише оболонка й роутер. Під час першого завантаження — `RouteFallback` (чорний екран з `output`).
- **`createAppRoutes()` — фабрика:** React Router змінює об'єкти маршрутів, коли розв'язує `lazy`, тому кожен роутер (HMR, тести) отримує власне дерево (знайдено тестом: другий роутер на спільних об'єктах не знаходив `/`).
- **Доступність маршрутизації:** `document.title` = «<назва> · RIFTROOM»; після клієнтської навігації фокус переходить на новий `<main>`, а `output aria-live` оголошує «Сторінка: …». На першому завантаженні фокус не чіпаємо.
- **Refresh / deep links / Back / Forward:** перевірено тестами (memory history) і в браузері (dev-сервер Vite віддає `index.html` для будь-якого шляху). Production-хостинг має робити той самий SPA-fallback — Stage 14 (Nginx `try_files`).

## 5. Підключений UI (`@riftroom/ui`, без дублікатів і без перевизначення стилів)

`WorkspaceFrame`, `WorkspaceHeader` (бренд — `Rift variant="mark"` + wordmark, посилання на `/`), `NavigationSidebar` (`renderLink` → `Link` React Router, `aria-current` для `/`), `WorkspaceDock` / `WorkspaceDockItem`, `WorkspaceStage` (слот `rift` → `Rift variant="hero"`), `ChatWidget` і `MusicWidget` (`dock-shared`), `MusicMiniPlayer`, `Rift` (`hero`, `compact`, `mark`), `Card`, `Field`, `Input`, `Button`, `Badge`.

Що свідомо ще не дії (немає відповідних маршрутів чи модулів): пункти рейки «Чат», «Музика», «Налаштування» і кнопки «Пошук», «Сповіщення» — `disabled` з доступними назвами; розгортання віджетів у Stage (кнопки expand не рендеряться без обробника). Відтворення в Music — лише стан інтерфейсу, без звуку. У смузі — позначка «Демо-дані» (MVP.md §4).

## 6. Fake / in-memory адаптери

| Що | Де | Призначення |
|---|---|---|
| `createInMemoryFetch(routes)` | `platform/http` | `fetch` без мережі для `HttpClient` (тести, запуск без бекенда); невідомий шлях → 404 |
| `createMemoryStorage()` | `platform/storage` | налаштування в пам'яті; також запас для `createBrowserStorage`, якщо Web Storage заблоковано |
| `createBrowserStorage(localStorage)` | `platform/storage` | простір імен `riftroom:`, жодних секретів, жодних винятків назовні |
| `createWorkspacePreview()` | `app/demo` | демо-розмови й трек для Dock |

Демо-дані — **тимчасово** в `app/demo/`, бо модулів Chat / Music ще немає. *(Stage 4 PR D1: дані Chat перенесено в `modules/chat/infrastructure/demo`; в `app/demo/` лишилися дані Music. Stage 4 PR D2: дані Music і `FakePlaybackEngine` — у `modules/music/infrastructure/demo`; `app/demo/` видалено.)* З модулями (4.3) вони стануть demo-адаптерами портів у `modules/<name>/infrastructure/demo` за правилом F9 (лише в demo-збірці, з контрактними тестами портів).

## 7. Межі залежностей

- **L8 тепер перевіряється** (`web-react-only-in-app-and-presentation` у `.dependency-cruiser.cjs`): React, React Router, TanStack Query і React-хук Zustand — лише в `app/**`, `main.tsx` і `modules/*/presentation/**` (та публічному `index.ts` модуля); `zustand/vanilla` дозволено в application. Фікстури порушень і дозволених імпортів — `scripts/tests/fixtures/web-arch/`, тест — `scripts/tests/web-architecture-rules.test.mjs`.
- Без змін і зелені: F5 (`platform` ↛ `app` / `modules`), G3 (web ↛ backend), G9 (без Storybook у production), ізоляція Three.js (Rift hero — окремий lazy-чанк; `check-web-bundle.mjs`).
- `platform/**` не знає React; `app/demo` імпортує з `@riftroom/ui` лише типи DTO.

## 8. Залежності

`react-router` **8.5.2** (точна версія, як у TECH_STACK; 8.5.3 вийшла за день до встановлення — не взята), `@testing-library/user-event` ^14.6.13 (dev, та сама версія, що в `ui`). `npm audit` — 0.

## 9. Точки розширення для Stage 4 PR B

1. `modules/workspace` (domain `computeLayout` + інваріанти, use cases, `SurfaceNavigatorPort`, `LayoutPreferencesPort`) — створюється в `createApp`, додається до `AppDependencies`.
2. Адаптер `SurfaceNavigatorPort` над `app.router` (маршрути поверхонь `/chat/:id`, `/music/...` під індексним маршрутом); `LayoutPreferencesPort` над `dependencies.storage`.
3. `WorkspaceScreen` → `modules/workspace/presentation`; Dock / Stage з результату `computeLayout`; пункти рейки «Чат» / «Музика» стають посиланнями з `aria-current`.
4. Реєстр dockable-дескрипторів Chat / Music (4.3) у composition root; `app/demo` → demo-адаптери модулів.
5. Разом із першим модулем — правила F2 / F3b / F7 / F9, L4 / L7 (ROADMAP §6).

## 10. Відомі обмеження

- Модулів ще немає; екрани в `app/screens/` тимчасові.
- Auth — лише вигляд; Chat / Music — демо-дані без дій поза станом інтерфейсу.
- Radix `ScrollArea` вставляє `<style>` — питання CSP для Stage 3 PR D (hardening), тут не змінювалось.
- SPA-fallback для production-хостингу — Stage 14.
- E2E (Playwright) для маршрутів ще немає: поведінку refresh / deep link / Back / Forward покривають тести з memory history і ручна перевірка в Chrome.
- Попутно: прозорість штрихів `compact`-розлому піднято (лише `size="compact"`), бо після оптимізації PR C він був ледь помітним на Auth / 404. Геометрія Torn Reality не змінювалась.
