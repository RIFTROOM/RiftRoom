# RIFTROOM — Roadmap

> **Статус:** Stage 0 approved (PR #1 merged). Поточний фокус — MVP-first у `mvp`; кожен наступний технічний етап запускаємо після погодження PR попереднього.
> Одна задача (`N.M`) = один невеликий Pull Request з власними тестами й зеленим CI.
> Продукт — [PRODUCT.md](PRODUCT.md) · Архітектура — [ARCHITECTURE.md](ARCHITECTURE.md) · Стек — [TECH_STACK.md](TECH_STACK.md).

## Поточний маршрут: MVP-first

**Спершу перша робоча версія у `mvp`, потім PR `mvp → dev` і подальші функції у `dev`.** Цей порядок замінює колишній «dev-first». Повна дорожня карта нижче описує весь продукт; етапи Backend/Auth/Realtime/Rooms не блокують презентаційну версію на demo-адаптерах. Детальний backlog і критерії — [MVP.md](MVP.md).

### Backlog першої версії (послідовні PR у `mvp`)

| Крок | Гілка (приклад) | Результат | Мінімальна перевірка |
|---|---|---|---|
| 0 | `chore/ci-mvp-branch` | CI для mvp (PR #2, виконано) | Repository + Security на PR у mvp |
| 1 | `chore/mvp-monorepo` | npm/Turbo toolchain, React/Vite skeleton, NestJS skeleton за потреби, архітектурні правила | npm ci; збірка, typecheck, lint, boundary fixture |
| 2a | `chore/mvp-ui-tooling` | **інструменти** дизайн-системи: `packages/ui` (Tailwind 4, тимчасові токени, shadcn/ui ×7, Radix, lucide, Motion, Inter), `apps/storybook` (a11y + story-тести в Chrome), 3D-стек Infinite Rift із WebGL smoke test, правила G5 / G9 — [UI_TOOLING.md](implementation/UI_TOOLING.md) | npm ci, lint, typecheck, test (у т. ч. Storybook у Chrome), build, check:arch, audit |
| 2 | `feat/mvp-design-system` | токени, shadcn/ui, Storybook, Neon Rift | story smoke / a11y / responsive |
| 3 | `feat/mvp-workspace` | Dock + Stage, URL navigation, три стани, переміщення | unit computeLayout, Playwright переходи й клавіатура |
| 4 | `feat/mvp-local-audio` | справжній PlaybackEngine/HtmlAudioDriver, local-audio, playlist queue | play/pause/seek/next; 20 переміщень без перезапуску аудіо |
| 5 | `feat/mvp-chat` | demo Chat із надсиланням/редагуванням/реакціями | контрактні тести demo ports, UI e2e |
| 6 | `feat/mvp-auth-profile` | demo login/register/profile, без production credential storage | validation, session UI, keyboard/a11y |
| 7 | `chore/mvp-release-candidate` | зібраний сценарій, smoke в Chromium/Firefox/WebKit, демо-дані | повний e2e, CI зелений, ліцензії треків |
| 8 | PR `mvp → dev` | фіксація першої версії як бази для розвитку; у тому самому PR `target-branch` Dependabot повертається з `mvp` на `dev` | review, CI, merge лише за дозволом |

Не вдавати, що однаковий код Demo є production backend. Невизначені етапи — Node/npm compatibility spike, музичні ліцензії й точність плеєра — обов'язкові технічні перевірки, а не формальність.

## 1. Огляд етапів і залежностей

```
Stage 0  Discovery & Architecture (документація)                      ✓ завершено
   │
Stage 1  Monorepo & Toolchain ──▶ Stage 2  Contracts & Architecture Tests
   │                                  │
   ├──▶ Stage 3  Design System ──▶ Stage 4  Web Foundation & Workspace (на fake-адаптерах)
   │                                  │
   └──▶ Stage 5  Backend Foundation ──┤
                                      ▼
                    Stage 6  Auth & Users (end-to-end)
                                      ▼
                    Stage 7  Realtime & Presence ──────────────▶ Stage 14 Deployment (паралельно)
                                      ▼
                    Stage 8  Playback & Music (local-audio)
                                      ▼
            Stage 9  Social & Profile ──▶ Stage 10 Chat ──▶ Stage 11 Playlists
                                      ▼
                    Stage 12 Listening Rooms
                                      ▼
                    Stage 13 Notifications
                                      ▼
                    Stage 15 MVP-α Hardening → закрита бета

Паралельний трек R: дослідження production-провайдера музики → ADR (до публічного запуску)
MVP-first: етапи 1–4 + частини 8 і 10 на demo-адаптерах → готова перша версія в `mvp` → PR у `dev`
```

| Етап | Залежить від | Можна паралельно з |
|---|---|---|
| 1 Monorepo & Toolchain | 0 | — |
| 2 Contracts & Architecture Tests | 1 | 3, 5 |
| 3 Design System | 1 | 2, 5 |
| 4 Web Foundation & Workspace | 2, 3 | 5 |
| 5 Backend Foundation | 1, 2 | 3, 4 |
| 6 Auth & Users | 4, 5 | — |
| 7 Realtime & Presence | 6 | 14 |
| 8 Playback & Music | 7 | 14 |
| 9 Social & Profile | 7 | 8 |
| 10 Chat | 8 (картка треку), 9 | 11 |
| 11 Playlists | 8, 9 | 10 |
| 12 Listening Rooms | 8, 9 | — |
| 13 Notifications | 9, 10, 12 | — |
| 14 Deployment | 7 | 8–13 |
| 15 MVP-α Hardening | 12, 13, 14 | — |
| R Production provider research | 0 | усе |

## 2. Віхи

| Віха | Етапи | Що можна показати |
|---|---|---|
| **M0 — Architecture approved** | 0 | затверджена документація |
| **M-Demo — Presentation MVP** | 1–4 + frontend-частини 8 і 10 + трек Demo | презентаційна версія в гілці `mvp` ([MVP.md](MVP.md)) |
| **M1 — Skeleton** | 1, 2 | порожні застосунки, зелений CI, архітектурні правила ловлять порушення |
| **M2 — Look & Feel** | 3, 4 | дизайн-система в Storybook; Workspace у браузері з трьома станами на fake-даних; екрани Auth |
| **M3 — Signed In** | 5, 6, 7 | реальна реєстрація / вхід, сесії, одне WS-з'єднання, presence |
| **M4 — Music Never Stops** | 8 | відтворення `local-audio`, переміщення віджетів без переривання музики |
| **M5 — Social Core** | 9, 10, 11 | друзі, блокування, чат у реальному часі, плейлисти |
| **M6 — Together** | 12, 13 | Listening Rooms із синхронізацією, сповіщення |
| **M7 — MVP-α** | 14, 15 | закрита бета на staging / production-подібному середовищі |
| **M8 — Public launch** | M7 + трек R + інтеграція провайдера | публічний запуск (окреме рішення власника) |

## 3. Етапи

Формат кожного етапу: **мета → задачі → критерії приймання → тести й CI → ризики**.

---

### Stage 0 — Product Discovery & Hexagonal Architecture

**Мета:** продуктова й технічна специфікація без коду.
**Результат:** документи в `docs/` і `README.md`.
**Критерії приймання:** 13 критеріїв постановки Stage 0 (усі документи, MVP, Workspace, гексагональні модулі, узгоджені межі, незалежний PlaybackEngine, npm Workspaces, без MF, перевірений стек, roadmap невеликими задачами, явні відкриті рішення, жодного коду).
**Вихід:** рішення власника щодо відкритих питань, позначених як блокери Stage 1 ([README.md](../README.md#статус-проєкту)).

---

### Stage 1 — Monorepo & Toolchain Foundation

**Мета:** відтворюване monorepo на npm Workspaces + Turborepo з зеленим CI.

| Задача | Зміст |
|---|---|
| 1.1 | ✅ **Вже виконано фундаментом** (commit `dea055a`): новий репозиторій `RIFTROOM/RiftRoom` з чистою історією, гілки `main` / `dev` / `mvp`, CI `Repository` + `Security`, Dependabot, шаблон PR, `CONTRIBUTING.md`, чернетки ruleset-ів, `scripts/verify-repository.mjs`. Документація Stage 0 вже інтегрована через PR #1 у `dev`, а потім до `mvp`; PR #2 додав CI-тригери. Ruleset-и неможливо активувати на поточному приватному плані організації — ризик задокументовано |
| 1.2 | ✅ **Stage 1 PR** — **Оновлення** наявного кореневого `package.json` (`packageManager`, `engines`, скрипти; `workspaces` + `tests/*` — разом із першим e2e-workspace) і `.nvmrc` — за таблицею розбіжностей [TECH_STACK.md](TECH_STACK.md#поточний-фундамент-репозиторію-і-розбіжності); нові `.npmrc` (`engine-strict`, `allow-git=none`) і `turbo.json`. Наявні `.gitignore`, `.editorconfig`, `verify-repository.mjs` розширюються, а не замінюються |
| 1.3 | ✅ **Stage 1 PR** — `@riftroom/config`: tsconfig `base` / `react` / `node`, oxlint (`base`, `react`). Prettier і спільний пресет Vitest **не додано**: поки немає споживачів (кожен workspace має власний `vitest.config`) |
| 1.4 | ✅ **Stage 1 PR** ([STAGE_1_SPIKE.md](implementation/STAGE_1_SPIKE.md), [ADR-0005](decisions/0005-npm-install-strategy.md); Prisma / Storybook / Playwright — у відповідних етапах) — **Спайк npm 12 + Turborepo** за планом S1–S8 з [ADR-0002 §4](decisions/0002-npm-workspaces.md#4-спайк-stage-1-задача-14): linked проти hoisted, Turborepo (`--affected`, кеш, `prune --docker`), Vite / Vitest / Nest / `prisma generate` / Storybook / Playwright, phantom-імпорт, `allowScripts` у CI, dependency confusion. Результат — ADR-0005; за невдачі — fallback з [ADR-0002 §5](decisions/0002-npm-workspaces.md#5-fallback) |
| 1.5 | ✅ **Stage 1 PR** — `apps/web` (тимчасовий екран фундаменту з перевіркою API) і `apps/api` (`GET /api/health`), `packages/contracts` (`HealthResponse`, споживають обидва) — без бізнес-коду |
| 1.6 | ✅ **Stage 1 PR** — dependency-cruiser (перелік реалізованих правил — [PROJECT_STRUCTURE.md §3.5](PROJECT_STRUCTURE.md#35-стан-перевірок-після-stage-1)), тести правил на навмисних порушеннях, `scripts/check-workspace-deps` (G10, узгодженість версій, `workspace:` / `catalog:`) |
| 1.7 | ✅ **Stage 1 PR** — **Розширення** наявного `ci.yml` (задачі `Repository` і `Security` лишаються): lint → typecheck → test → build → `check:arch` у міру появи коду; перевірку pnpm/yarn/bun-артефактів і `workspace:` уже виконує `verify-repository.mjs` — додати `catalog:` |
| 1.8 | **Виконано (PR #2)**: `chore/ci-mvp-branch` — гілка `mvp` у тригерах CI (`push` і `pull_request`) і ruleset `mvp.json`; перевірка в налаштуваннях GitHub, чи ruleset-и / branch protection реально **застосовуються** до `mvp` ([MVP.md §10](MVP.md#10-ci-для-mvp)). Може йти до Stage 1 — це не код застосунку. **CI triggers виконано; захист гілок наразі недоступний через план GitHub** (див. трек MVP-first) |

**Критерії приймання**
- На чистій машині з Node 26.13 / npm 12.2: `npm ci` і `npm run build lint typecheck test check:arch` — успішні; те саме в CI.
- Один `package-lock.json`; у репозиторії немає pnpm/yarn/bun-файлів.
- `turbo run build --affected` у PR перевіряє лише змінене.
- `npm run dev --workspace @riftroom/web` і `--workspace @riftroom/api` запускаються.
- ADR-0005 фіксує стратегію встановлення.

**Тести й CI:** smoke health-тест API; тест, що depcruise-правило ловить навмисне порушення у фікстурі.
**Ризики:** несумісність linked-стратегії з інструментами (→ fallback hoisted + G8); npm 12 не встановлено за замовчуванням у Node 26 (→ крок у CI і README).

---

### Stage 2 — Contracts & Architecture Tests

**Мета:** спільна мова FE ↔ BE і автоматичні межі, що реально працюють.

| Задача | Зміст |
|---|---|
| 2.1 | `@riftroom/contracts`: `common` (UUIDv7 branded IDs, `ErrorCode`, `ApiError`, курсорна пагінація, ack), health; збірка `dist` + умова `@riftroom/source` |
| 2.2 | Snapshot JSON Schema усіх експортованих схем (`z.toJSONSchema`); процедура свідомого оновлення |
| 2.3 | Контракт часу кімнати: `RoomPlaybackSnapshot` + `expectedPositionMs()` + **спільні тест-вектори** (JSON), які пізніше проганяють FE і BE |
| 2.4 | Архітектурні фікстури: навмисно погані імпорти для кожного правила L / F / B → CI доводить, що правила спрацьовують |
| 2.5 | `scripts/check-singletons` (F6, F8) і `scripts/check-prisma-boundaries` (B6, на фікстурній схемі) |

**Критерії приймання:** web і api імпортують схеми з `contracts`; зміна схеми без оновлення snapshot ламає CI; кожне правило з [PROJECT_STRUCTURE.md §3](PROJECT_STRUCTURE.md#3-правила-імпортів) має фікстуру-порушення, яку CI ловить.
**Ризики:** надто рання деталізація контрактів → у Stage 2 лише спільні базові схеми, доменні — разом із модулями.

---

### Stage 3 — Design System Foundation

**Мета:** візуальна мова RIFTROOM у `@riftroom/ui` + Storybook. **Дизайн-гейт:** власник затверджує напрям.

| Задача | Зміст |
|---|---|
| 3.1 | Прототипи неону A і D (DESIGN D-1), фону (D-2), шрифтів (D-3) на трьох екранах (Auth, порожній Workspace, Workspace з чатом) у Storybook → **рішення власника** |
| 3.2 | Токени (примітиви + семантика), Tailwind 4 `@theme`, вимкнена стандартна палітра; тести контрасту всіх пар |
| 3.3 | Ініціалізація shadcn у `packages/ui`; базові примітиви: Button, Input, Label / Field, Textarea, Checkbox, Switch, Dialog, Popover, DropdownMenu, Tooltip, Slider, ScrollArea, Avatar, Toast |
| 3.4 | `Rift` (`hero`, `compact`, `mark`), reduced-motion, forced-colors |
| 3.5 | `WorkspaceFrame` (Dock + Stage, слоти, порожній стан із розломом) |
| 3.6 | `apps/storybook`: foundations (MDX), stories усіх компонентів, a11y-перевірки, interaction tests |
| 3.7 | Перевірка production-CSP (`style-src 'self'`) для компонентів UI |

**Стан після UI tooling (`chore/mvp-ui-tooling`, 2026-11-25) — підготовка, а не виконання етапу:**

| Задача | Стан |
|---|---|
| 3.1 | ✅ рішення власника 2026-11-25: D-1 Cyan Ion, **D-2 C (усе `#000`)**, **D-3 B (Inter + `opsz`)**, **D-13 B (світла основна дія)**; прототипи лишаються в Storybook як історія вибору (PR A) |
| 3.2 | ✅ реалізовано в PR A за рішеннями D-1 / D-2 / D-13: `--stage`, родина `--signal*`, шкала типографіки, трекінг, фокус; вимкнена стандартна палітра; тести контрасту й тести самих рішень. Градієнт розлому — PR C |
| 3.3 | **реалізовано (PR A), очікує візуального затвердження:** Button, Input, Card, Avatar, Badge (+`count`), Separator, Tooltip, Label, Field, Textarea, Checkbox, Switch, Dialog, Popover, DropdownMenu, Slider, ScrollArea, Toast (Radix, без `sonner` — CSP) |
| 3.4 | **знято (D-16, 2026-12-03): розлом і 3D-стек видалено в Stage 4.6 — [APP_SHELL.md §6](implementation/APP_SHELL.md#6-infinite-rift--видалено-stage-46-d-16).** Історія: реалізовано (PR C): `Rift` у формі затвердженого концепту №1 «Torn Reality» (`hero` 3D + 2.5D fallback, `compact`, `mark`), reduced motion, forced colors, втрата контексту, пауза поза екраном, інтеграція в `WorkspaceStage.rift`; браузерні тести глибини й cleanup; виміри продуктивності — INFINITE_RIFT.md (`INFINITE_RIFT.md` видалено в Stage 4.6) |
| 3.5 | **реалізовано (PR B), очікує візуального затвердження:** `WorkspaceFrame`, `WorkspaceDock`, `WorkspaceStage` (слот `rift`), `NavigationSidebar`, `WorkspaceHeader`, `ChatWidget` / `MusicWidget` (dock-shared / dock-full / stage), `MusicMiniPlayer`; адаптивність desktop / tablet / mobile (mobile — пропозиція D-9); **D-7 = A (глобальна смуга), затверджено 2026-11-25** |
| 3.6 | частково: MDX foundations, stories Buttons / Forms / Overlays, прототипи D-2 / D-3 / D-13 (PR A); stories Workspace / Navigation / Header (D-7) / Dock / Widgets з interaction-тестами й axe (PR B). Stories Rift / Auth — PR C, D |
| 3.7 | не почато |

**Критерії приймання:** усі stories проходять axe без порушень; контраст-тести зелені; `Rift` і три стани `WorkspaceFrame` затверджені власником; немає `<style>`-інжекцій, що порушують CSP (або є задокументоване рішення).
**Ризики:** «вічний» вибір кольору → обмежити 3.1 двома варіантами й одним раундом правок; shadcn-компоненти, що конфліктують із CSP.

---

### Stage 4 — Web Foundation & Workspace

**Мета:** каркас frontend і Dynamic Workspace, що працює на **fake-адаптерах** (без backend).

| Задача | Зміст |
|---|---|
| 4.1 | `app/composition` (`createApp`), провайдери, React Router (data mode), lazy-розділи; `platform/http` + `platform/storage` |
| 4.2 | Модуль `workspace`: domain `computeLayout` + інваріанти, use cases, `SurfaceNavigatorPort` (React Router), `LayoutPreferencesPort` |
| 4.3 | Плейсхолдер-модулі Chat і Music з трьома `placement`; реєстр dockable-дескрипторів |
| 4.4 | **Спайк A-2 і D-8:** «стабільні екземпляри» (portal host) vs лише винесений стан; View Transitions vs FLIP → ADR-0006 |
| 4.5 | Переміщення: кнопки, клавіатурні скорочення (якщо D-4 затверджено), фокус і `aria-live`, «Назад» |
| 4.6 | Модуль `auth` (presentation + application) з fake `AuthApiPort`: Login, Register, Verify, Reset — повний UX без backend |
| 4.7 | Адаптивний Workspace за затвердженим мобільним сценарієм (D-9 / P-4); виконано як responsive, accessibility & UX hardening усіх екранів |

**Стан (2026-12-03):**

| Задача | Стан |
|---|---|
| 4.1 | **реалізовано (PR A, `feat/mvp-web-app-foundation`), очікує review:** `createApp` + типізовані `AppDependencies` (DI через композицію, `dispose()`), `AppProviders`, межі помилок, React Router 8.5.2 (data mode): `/`, `/login`, `/register` (presentation-only), `*`; усі екрани lazy; доступність маршрутизації (title, фокус, `aria-live`); `platform/http` (+ in-memory fetch), `platform/storage`; Workspace із компонентів `@riftroom/ui` і Infinite Rift на демо-даних; правило L8 — [WEB_FOUNDATION.md](implementation/WEB_FOUNDATION.md) |
| 4.2 | **реалізовано (PR B, `feat/mvp-workspace-domain`), очікує review:** перший модуль `modules/workspace` (domain `computeLayout` + інваріанти, use cases, `SurfaceNavigatorPort` над React Router, `LayoutPreferencesPort` над `KeyValueStorage`, versioned preferences), маршрути `/chat`, `/chat/:conversationId`, `/music`; WS-1…WS-6, WS-8 на демо-даних; правила F2, F3b, F7, F9, L4, L7 — [WORKSPACE_DOMAIN.md](implementation/WORKSPACE_DOMAIN.md) |
| 4.3 | частково: реєстр dockable-дескрипторів (`DockableDefinition` + `DockableSurface`) і три `placement`. **Модуль Chat — реалізовано (PR D1, `feat/mvp-chat-module`), очікує review:** `modules/chat` (domain, `ChatApiPort`, use cases, демо-адаптер із контрактними тестами, presentation), підключено через composition root; демо-дані в пам'яті, **не realtime** — [CHAT_MODULE.md](implementation/CHAT_MODULE.md). **Модуль Music — реалізовано (PR D2, `feat/mvp-music-module`), очікує review:** `modules/music` (domain `Track` / `MusicQueue`, `MusicApiPort`, `PlaybackSessionPort`, use cases, демо-адаптери з контрактними тестами, presentation); демо-сесія відтворення **без звуку**, справжній PlaybackEngine — Stage 8 — [MUSIC_MODULE.md](implementation/MUSIC_MODULE.md) |
| 4.4 | **реалізовано (PR C, `feat/mvp-stable-docking`), очікує review:** спайк A-2 виміряно в Chrome. Обрано «стан поза React» замість portal host; анімації переходу немає до рішення D-8 (View Transitions перевірено: у поточній синхронізації морфінгу немає) — [ADR-0006](decisions/0006-stable-docking.md), [STABLE_DOCKING.md](implementation/STABLE_DOCKING.md) |
| 4.5 | **реалізовано (PR C):** переміщення кнопками, рейкою й історією браузера; фокус на заголовок модуля в новому місці, `aria-live`; чернетки, пошук, стан Music і прокрутка зберігаються; FakePlaybackEngine поза React доводить незмінність життєвого циклу; Playwright E2E у CI. Скорочення — ні (D-4 не затверджено) |
| 4.3+ (PR D2.5) | **знято (D-15 вимкнув, D-16 видалив у Stage 4.6).** Історія: `feat/mvp-infinite-rift-redesign`: Infinite Rift — глобальний повноекранний фон Workspace (`WorkspaceFrame.background`, один екземпляр на всі маршрути, без перемонтувань), нова композиція (11 м'якших аркушів, серпанок, світіння між шарами, дно безодні), рівні якості з бюджетом пікселів, статичний 2.5D-fallback, темне скло панелей на токенах; виміри до / після — `INFINITE_RIFT.md` (видалено в Stage 4.6) |
| 4.x (D-15, PR 1/3) | **реалізовано (`feat/mvp-apple-inspired-redesign`), очікує review:** Apple-inspired App Shell — токени D-15, Sidebar · головна · контекстна панель, Головна = соціальна стрічка (модуль `social`, демо), Chat — окремий розділ, «Зараз грає» в панелі, Infinite Rift знято з інтерфейсу — [APP_SHELL.md](implementation/APP_SHELL.md). Далі: PR 2 (Social Feed UI), PR 3 (Chat / Music integration) |
| 4.x (D-15, PR 2/3) | **реалізовано (`feat/mvp-social-feed-ui`), очікує review:** Social Feed UI — композер (локальна публікація «лише на цьому пристрої», валідація, поточний трек / демо-зображення), п'ять типів постів (зокрема кімната прослуховування без фальшивого «Приєднатися»), меню поста (сховати / повернути / видалити свій), Friends Activity у контекстній панелі (демо-знімок, не realtime; смуга на tablet / mobile) — [SOCIAL_MODULE.md](implementation/SOCIAL_MODULE.md). Далі: PR 3 (Chat / Music integration) |
| 4.x (D-15, PR 3/3) | **реалізовано (`feat/mvp-chat-music-integration`), очікує review — Apple-inspired redesign завершено (3/3):** Chat — сторінка з двома колонками (розмови · розмова; на телефоні по одній із «До розмов»), чесне «Надіслати — незабаром»; Music — сторінка (зараз грає, черга, бібліотека «Вподобане»); компактний «Зараз грає» в контекстній панелі; міні-плеєр 44 px над нижньою навігацією; одна playback session і одна видима play / pause на будь-якій ширині; domain / application не змінено — [CHAT_MUSIC_PAGES.md](implementation/CHAT_MUSIC_PAGES.md) |
| 4.6 | **реалізовано (`feat/mvp-auth-demo-module`), злито в `mvp` (PR #34; видалення розлому D-16 — PR #36):** модуль `auth` (domain, `AuthApiPort`, use cases, `DemoAuthAdapter` із контрактними тестами, presentation) — Login, Register → Verify, Forgot → Reset, демосесія з відновленням після reload, профіль `/account` і «Вийти»; профіль у Sidebar / верхній панелі; автор публікацій — через `ViewerPort`; коди підтвердження й відновлення — **демокод на екрані, листи не надсилаються**, пароль ніде не зберігається; захист `returnTo` від open redirect; unit, інтеграційні, Storybook і Playwright E2E (9 розмірів); **розлом (Infinite Rift) видалено повністю за рішенням власника (D-16)** — компонент, 3D-стек Three.js, токени `rift-*`, WebGL-тести — [AUTH_MODULE.md](implementation/AUTH_MODULE.md) |
| 4.7 | **реалізовано (`feat/mvp-responsive-a11y-hardening`), очікує review:** responsive, accessibility & UX hardening усіх екранів (11 маршрутів × 9 обов'язкових розмірів + проміжні ширини, 200 % zoom, text spacing, live resize) — 12 підтверджених дефектів виправлено без зміни композиції D-15 і domain / application: підказки навігації поза контейнером, фокус у forced colors, фокус composer-а, reflow розмови Chat (0 px повідомлень при 200 %), 16 px поля на touch (iOS zoom), safe areas, клавіатура на телефоні, переповнення й обрізання на 320 px, favicon 404, ціль пошуку; регресійні unit / Storybook / Playwright тести, виміри до / після — [RESPONSIVE_A11Y_HARDENING.md](implementation/RESPONSIVE_A11Y_HARDENING.md). Мобільний сценарій D-9 / P-4 реалізовано як пропозицію — формальне затвердження за власником |

Stage 3 PR D (3.7, CSP hardening) ще не виконано — Stage 3 не закрито; PR A від нього не залежить (CSP у web не змінювався).

**Критерії приймання:** WS-1…WS-8 виконуються на fake-даних; модуль ніколи не в двох місцях (unit + e2e); переміщення не перемонтовує фіктивний «engine-лічильник» поза React (доказ інваріанту ще до справжнього плеєра); повна клавіатурна навігація; axe чисто.
**Тести й CI:** unit `computeLayout` (усі переходи), use cases з in-memory навігатором; Playwright: три стани, перемикання, повернення, deep link, back/forward, reduced-motion.
**Ризики:** складність анімації з React-перемонтуванням → рішення спайку 4.4 до 4.5.

#### Звіт про готовність Stage 4 (2026-12-03, після 4.7) — **не затверджено**

Задачі 4.1–4.7 реалізовано; 4.1–4.6 злито в `mvp`, 4.7 — у PR на review. Перевірено кожен критерій приймання — чесно, без позначки «завершено». **Stage 4 не закрито: остаточне затвердження — за власником проєкту.**

| Критерій | Стан | Доказ / що відкрито |
|---|---|---|
| WS-1…WS-5 (Dock-сценарії) | замінено рішенням D-15 | Композиція Dock · Stage історична; її еквівалент — Sidebar · головна · контекстна панель, Chat і Music — сторінки головної області, «Зараз грає» — у панелі / міні-плеєрі ([APP_SHELL.md](implementation/APP_SHELL.md)). Формулювання WS-1…WS-5 у PRODUCT.md не оновлено під D-15 — потрібне рішення власника |
| WS-6 модуль ніколи не в двох місцях | виконано | unit + Playwright (одна видима play / pause на будь-якій ширині, зокрема при live resize — 4.7) |
| WS-7 інші розділи в головній області | **не виконано** | Кімнати, друзі, налаштування — пізніше (кнопки «незабаром»); `/account` — окремий екран модуля `auth` поза Workspace |
| WS-8 відновлення після reload | виконано | URL + налаштування, Playwright (reload зберігає розмову й чернетку) |
| «Engine-лічильник» поза React не перемонтовується | виконано | `FakePlaybackEngine`, `stable-docking.test.tsx`, [ADR-0006](decisions/0006-stable-docking.md) |
| Повна клавіатурна навігація | виконано в Chromium | Playwright (Tab-порядок, фокус-кільця, forced colors — 4.7); D-4 (скорочення) **не затверджено** |
| axe чисто | виконано в Chromium | 0 порушень: 11 маршрутів × 9 розмірів (143 перевірки, 4.7) + Storybook a11y |
| Playwright: стани, deep link, back / forward, reduced motion | виконано | `workspace`, `shell`, `pages`, `auth`, `hardening` (104 тести, 3 стабільні прогони в 4.7) |
| Анімація переходу (D-8) | **не вирішено** | Анімації немає до рішення D-8 |
| Мобільний сценарій (D-9 / P-4) | реалізовано як пропозицію | Нижня навігація + міні-плеєр + «До розмов»; формально **не затверджено** |
| Залежність від Stage 3 | **відкрито** | Stage 3 PR D (3.7, CSP; `<style>` від Radix ScrollArea) не виконано |
| Кросбраузерність, реальні пристрої, екранні читачі | **не перевірено** | Лише Chromium (Chrome); Firefox / WebKit — крок 7 backlog; iOS / Android і VoiceOver / NVDA / TalkBack — вручну, не виконувалось |

**Що потрібно для затвердження Stage 4:** рішення власника щодо WS-1…WS-5 / WS-7 після D-15, D-4, D-8, D-9 / P-4; review і merge PR 4.7; або явне перенесення відкритих пунктів (WS-7, CSP, кросбраузерність) у наступні етапи.

---

### Stage 5 — Backend Foundation

**Мета:** платформа API, дані, тестова інфраструктура.

| Задача | Зміст |
|---|---|
| 5.1 | `platform/config` (Zod env, fail fast), `platform/observability` (pino redact, health live / ready) |
| 5.2 | `infrastructure/docker/compose.dev.yml`: PostgreSQL 18, Redis (або Valkey — A-5), Mailpit |
| 5.3 | `platform/database`: Prisma 7.10.1 + `@prisma/adapter-pg`, multi-file schema, multiSchema, `UnitOfWork` через `@nestjs-cls/transactional` |
| 5.4 | `platform/redis` (ioredis, AOF/noeviction у compose, TTL-правило), `platform/http` (prefix, Helmet, ліміти тіла, Origin-guard, глобальний фільтр помилок → `ApiError`) |
| 5.5 | Testcontainers-пресет для інтеграційних тестів; `check-prisma-boundaries` на справжній схемі |
| 5.6 | Шаблон модуля (генератор не потрібен — документований приклад) на мінімальному модулі `users` |

**Стан (2026-12-04):**

| Задача | Стан |
|---|---|
| 5.1a | **реалізовано (`feat/mvp-api-env-config`), злито в `mvp` (PR #40):** `platform/config` — явна Zod-схема змінних, які API вже читає (лише `RIFTROOM_API_PORT`: типово 3000, ціле 1–65535; загальний `PORT` ігнорується, як і раніше); парсинг один раз у `main.ts` до створення Nest-застосунку; помилка (`ApiConfigError`) називає ключ і вимогу, без значень і без env; тести схеми та fail-fast старту; `/api/health` без змін — [README](../README.md#api-configuration) |
| 5.1b | **реалізовано (`feat/mvp-api-structured-logging`), злито в `mvp` (PR #41):** `platform/observability` — Pino, JSON-логи в stdout (і повідомлення самого Nest); один запис на завершений HTTP-запит: метод, шаблон маршруту (`<unmatched>` для 404), статус, тривалість; без URL / query, заголовків, cookies, тіл, env; `redact` для відомих секретних полів як другий захист; від повідомлень самого Nest — лише два точно дозволені стартові записи та фіксовані коди `nest.warning` / `nest.error` / `nest.fatal` без тексту, stack і аргументів; тести перевіряють фактичний JSON і відсутність маркерів секретів — [README](../README.md#api-logs) |
| 5.1 (решта) | health ready — у 5.4 (PR 1/2, нижче); liveness лишається `GET /api/health` (без змін) |
| 5.2 (1/3) | **реалізовано (`feat/mvp-compose-postgres`), злито в `mvp` (PR #42):** `infrastructure/docker/compose.dev.yml` — PostgreSQL 18.7 (digest), named volume за схемою образу 18 (`/var/lib/postgresql`), healthcheck `pg_isready`, порт лише `127.0.0.1`; CI `compose-dev.yml` — політика dev-only, реальний smoke (`SELECT 1`) у тимчасовому compose-проєкті на GitHub-hosted Linux — [README](../README.md#local-infrastructure-docker-compose-development-only). Далі: кеш (2/3), Mailpit (3/3) |
| 5.2 (2/3) | **реалізовано (`feat/mvp-compose-cache`), злито в `mvp` (PR #43):** Redis 8.12.0 (digest) як dev-дефолт — **A-5 (Redis чи Valkey) лишається відкритим**; `appendonly yes`, `appendfsync everysec`, `maxmemory-policy noeviction`, named volume `/data`, healthcheck `PING`, порт лише `127.0.0.1`; smoke у CI (PING, конфігурація, AOF) |
| 5.2 (3/3) | **реалізовано (`feat/mvp-compose-mailpit`), злито в `mvp` (PR #44):** Mailpit v1.34.1 (digest) — SMTP `127.0.0.1:1025`, UI / API `127.0.0.1:8025`, healthcheck `readyz`; smoke у CI: лист через SMTP з runner видно в HTTP API. Разом 1/3–3/3 — один `compose.dev.yml` |
| 5.3a | **реалізовано (`feat/mvp-prisma-postgres`), злито в `mvp` (PR #45):** Prisma 7.10.1 (`prisma`, `@prisma/client`, `@prisma/adapter-pg` — точні піни); `apps/api/prisma.config.ts`, multi-file `prisma/schema/base.prisma` (generator `prisma-client`, multiSchema — схема на модуль); початкова міграція створює лише порожні схеми модулів (§5.5), без таблиць; `platform/database/createPrismaClient()` через adapter-pg і `loadDatabaseConfig()` (окремо від `loadApiConfig` — старт API і `/api/health` від БД не залежать); правило B5 у dependency-cruiser з фікстурами; CI `database.yml` — чиста PostgreSQL 18 у тимчасовому compose-проєкті: `migrate deploy` з нуля, повторний deploy без повторного застосування, `migrate status`, відсутність drift, запити через PrismaClient / adapter-pg (`test:db`) — [README](../README.md#database-prisma). Install-скрипти `prisma` і `@prisma/engines` заборонені ([TECH_STACK §9](TECH_STACK.md#9-install-скрипти-npm-12-allowscripts)) |
| 5.3b | **реалізовано (`feat/mvp-prisma-nest-lifecycle`), злито в `mvp` (PR #46):** `platform/database` — `DatabaseModule` + `PrismaService` (один клієнт із `createPrismaClient()` на застосунок, `$disconnect()` в `onApplicationShutdown` — після зупинки HTTP-сервера); **явна активація** імпортом `DatabaseModule` з `modules/*/infrastructure` (B5; `AppModule` її не імпортує — фікстура порушення), тому старт API і `/api/health` без `DATABASE_URL` не змінились; некоректний `DATABASE_URL` при активації → `ApiConfigError` без значення; тести DI / lifecycle / ізоляції старту; у CI `database.yml` — запит через Nest-керований клієнт на PostgreSQL 18 і перевірка, що `app.close()` закриває з'єднання ([README](../README.md#database-prisma)) |
| 5.3c | **реалізовано (`feat/mvp-prisma-unit-of-work`), злито в `mvp` (PR #47):** ORM-нейтральний контракт `UnitOfWork` (`run(work)`) і токен `UNIT_OF_WORK` у backend shared kernel (`apps/api/src/shared/unit-of-work.ts`); реалізація `PrismaUnitOfWork` у `platform/database` — `nestjs-cls` 7.0.2 + `@nestjs-cls/transactional` 4.0.2 + `@nestjs-cls/transactional-adapter-prisma` 2.0.2 (точні піни з TECH_STACK; install-скриптів немає), interactive `$transaction` одного Nest-керованого `PrismaClient`; репозиторії — через `TransactionalPrisma` (усередині unit of work лише transaction client, без тихого fallback: після завершення — `UnitOfWorkClosedError`); **вкладеність приєднується** до зовнішньої транзакції без savepoints, невдача вкладеного `run` робить усю одиницю rollback-only (`UnitOfWorkRollbackError`); явна активація — `UnitOfWorkModule` з `modules/*/infrastructure` (B5 розширено на `nestjs-cls`, `@nestjs-cls/*`); CLS без middleware — HTTP і старт API не змінились; на PostgreSQL 18 у CI — справжні записи: commit, rollback, ізоляція паралельних транзакцій, вкладеність, тестова схема з унікальним на запуск ім'ям (видаляється лише створена цим запуском; при колізії чужа схема й дані лишаються — тест) і повторною drift-перевіркою ([README](../README.md#database-prisma)) |
| 5.3 (решта) | B6 `check-prisma-boundaries` — разом із першою моделлю в 5.5–5.6 (нижче) |
| 5.4 (1/2) | **реалізовано (`feat/mvp-redis-readiness`), злито в `mvp` (PR #48):** `platform/redis` — `ioredis` 6.1.0 (точний пін з TECH_STACK; install-скриптів немає), типізований `REDIS_URL` (`loadRedisConfig`, `ApiConfigError` без значення), **явна активація** `RedisModule` з `modules/*/infrastructure` (B7: `ioredis` / BullMQ / Socket.IO — лише `platform/**` і адаптери модулів; `platform/redis` — лише з `platform/redis` і `modules/*/infrastructure`; фікстури порушень); обмежена політика клієнта: без offline queue (команди під час збою відхиляються одразу, не накопичуються й не відтворюються), без повторів і повторного надсилання команд, таймаути connect 2 с / command 1 с / закриття сокета 1 с, перепідключення з backoff ≤ 2 с; клієнт закривається на `app.close()` (QUIT з таймаутом, далі disconnect — обмежено навіть при «замороженому» Redis); **TTL-правило** — `RedisService.setWithTtl` (`SET … EX`, 1 с…30 днів), бо `noeviction`; Redis лишається dev-дефолтом, **A-5 відкрите**. `GET /api/health/ready` — PostgreSQL (`SELECT 1`) і Redis (`PING`) через проби, які реєструють `DatabaseModule` / `RedisModule` (контролер не знає Prisma й ioredis): 200 лише коли обидва `up`, інакше 503 (`down` — збій або немає відповіді за 2 с, `inactive` — не активовано), без тексту помилок і адрес; не більше однієї перевірки на сховище одночасно; контракт `ReadinessResponse` у `@riftroom/contracts`; пул PostgreSQL отримав `connectionTimeoutMillis` 5 с. `/api/health` і старт демо без БД / Redis не змінились (ready → 503 `inactive`, доки жоден модуль не активує сховища). CI `database.yml` — PostgreSQL 18 + Redis у тимчасовому compose-проєкті: PING / TTL, readiness 200, закриття з'єднання, окремі зупинка й «заморожування» кожного сервісу з 503 і самовідновленням до 200, Redis недоступний на старті, без накопичення записів, обмежений shutdown, справжній процес API без `DATABASE_URL` / `REDIS_URL`, міграції й drift після рестартів ([README](../README.md#redis-and-readiness)) |
| 5.4 (2/2) | **реалізовано (`feat/mvp-http-foundation`), злито в `mvp` (PR #49):** `platform/http` — Helmet 8.3.0 (точний пін з TECH_STACK; без залежностей і install-скриптів): HSTS, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy` без камери / мікрофона / геолокації, без `X-Powered-By`; **без CSP** (API віддає лише JSON; CSP для web — окремий rollout); ліміти тіла: JSON ≤ 1 МБ (SECURITY §6), URL-encoded ≤ 16 кБ і пласко (форм немає) → 413; **Origin guard** для всіх змінюючих методів до читання тіла (ARCHITECTURE §11, SECURITY §4): `Origin` — лише точний збіг зі строгим allowlist `RIFTROOM_ALLOWED_ORIGINS` (Zod, fail fast, без значення в помилці; типово порожній), без `Origin` — лише `Sec-Fetch-Site: same-origin`, без обох — 403; **глобальний фільтр** → `ApiError` `{ error: { code, message } }` (`ErrorCode` / `ApiError` у `@riftroom/contracts`): фіксоване повідомлення на код, без тексту винятку, stack, шляху, query чи вводу; невідомі помилки → 500 `INTERNAL` і один фіксований запис логу (`event: http.unhandled_error`, `code`, статична `category`) — з винятку нічого не читається (ні name, ні message, stack, cause); шляхи поза `/api` теж 404 `ApiError` замість HTML Express. Префікс `/api`, `GET /api/health` і контракт `GET /api/health/ready` (200 / 503 `ReadinessResponse`) не змінились ([README](../README.md#http-layer)) |
| 5.5–5.6 | **реалізовано (`feat/mvp-users-foundation`), злито в `mvp` (PR #51):** мінімальний **внутрішній** модуль `users` як документований шаблон модуля ([API_MODULE_TEMPLATE.md](implementation/API_MODULE_TEMPLATE.md)): перша модель `User` у `prisma/schema/users.prisma` (`@@schema("users")`; id — UUIDv7 від застосунку, унікальний email у нижньому регістрі, `created_at`) і міграція `20261204000000_users_first_model` (лише expand: `users.users`); domain (`normalizeEmail`, типізовані помилки без персональних даних), порт `UserRepository`, `PrismaUserRepository` через `TransactionalPrisma` (зайнятий email → `EmailAlreadyRegisteredError` лише за індексом `users_email_key`), явна активація БД у `infrastructure`. Без endpoint, реєстрації, логіну, сесій, фасаду й UI; `AppModule` модуль не імпортує — старт без БД, `/api/health` і readiness без змін. **B6** — `scripts/check-prisma-boundaries.mjs` у `check:arch` на справжній схемі (делегати, типи клієнта, згенеровані файли моделей, сирий SQL на чужу схему; правила файлів схеми) з позитивними й негативними фікстурами; з першим backend-модулем — **L5** (dependency-cruiser + імена через oxlint) і **B3** (граф §5.3) з фікстурами. **Testcontainers 12.2.2** (точний пін; install-скрипти `ssh2` / `cpu-features` / `protobufjs` заборонено; override `glob` 14.0.7 — 0 вразливостей): пресет PostgreSQL 18 / Redis з образів `compose.dev.yml`, tmpfs, випадковий пароль, `migrate deploy` з нуля, `DATABASE_URL` / `REDIS_URL` оточення не використовуються; справжній тест репозиторію (контракт порту, UnitOfWork, гонка за email); окремий CI-job перевіряє, що не лишилось контейнерів і томів ([README](../README.md#integration-tests-testcontainers)) |

**Критерії приймання:** `GET /api/health/ready` перевіряє БД і Redis; некоректний env не дає стартувати (для наявних змінних — 5.1a); інтеграційний тест репозиторію на Testcontainers проходить у CI; міграції застосовуються з нуля.
**Ризики:** Docker недоступний у середовищі розробки — вирішено так: справжні контейнери (compose-проєкти й Testcontainers) запускаються в CI на GitHub-hosted runners, локально — за наявності Docker (`npm run test:containers`); сумісність Prisma з обраною версією PostgreSQL — перевіряється в CI на PostgreSQL 18.

---

### Stage 6 — Auth & Users (end-to-end)

**Мета:** AUTH-1…6, PROF-1 (базово), PROF-3.

| Задача | Зміст |
|---|---|
| 6.1 | `users`: акаунт, профіль (handle, display name), приватність; `UsersFacade` |
| 6.2 | `auth`: credentials (Argon2id — вибір пакета), сесії (cookie, хеш, кеш Redis), `SessionValidator`, guard, `@CurrentUser` |
| 6.3 | Реєстрація + верифікація email (`Mailer`, Mailpit), повторне надсилання |
| 6.4 | Вхід / вихід, rate limits, прогресивна затримка |
| 6.5 | Відновлення пароля, revoke інших сесій |
| 6.6 | Список сесій і завершення |
| 6.7 | Web: справжні адаптери auth, guard маршрутів, стани unverified / authenticated |

**Стан (2026-12-06):**

| Задача | Стан |
|---|---|
| 6.1–6.2 | **злито в `mvp` (#56, `b42559e`)** — один PR, лише backend і **внутрішньо** ([USERS_AUTH_FOUNDATION.md](implementation/USERS_AUTH_FOUNDATION.md)). `users`: роль, статус, `email_verified_at`, профіль (handle за рішенням **P-6 для MVP** (власник погодив на review) — латиниця ASCII, канонічна форма в нижньому регістрі, CHECK у БД; display name — Unicode NFC), приватність з безпечними дефолтами; `UsersFacade` (`create`, `getById`, `getPublicProfiles` — лише id / handle / display name, `getPrivacy`). Міграції лише expand: користувачі Stage 5 зберігаються без вигаданих профілів (перевірено оновленням з даними Stage 5 і чистою установкою). `auth`: Argon2id (`@node-rs/argon2` 2.2.2, без install-скриптів; macOS arm64 і Linux glibc перевірено, **musl — ні**), сесії (opaque-токен, у БД і Redis лише SHA-256, 30 / 90 днів, кеш ≤ 5 хв з fail-closed відкликанням), `SessionValidator` у `shared`, `SessionGuard` і `@CurrentUser()` у `platform/http/session`, cookie `__Host-rr_session`. **B2** перевіряється. За рішенням власника на review — справжні FK `auth.credentials` / `auth.sessions` → `users.users(id)` з `RESTRICT` (без каскаду); relation-поля `fk_*` потрібні Prisma для drift і ізольовані правилом B6 (жоден код не може їх назвати). Без endpoint-ів, листів, фронтенду; `AppModule` модулі не імпортує — старт без БД / Redis і health / readiness без змін |
| 6.3 | **реалізовано (`feat/mvp-auth-registration`), очікує review** — backend, **opt-in** `RIFTROOM_AUTH_HTTP=enabled` ([AUTH_REGISTRATION.md](implementation/AUTH_REGISTRATION.md)). `POST /api/auth/register`, `/email/resend`, `/email/verify`: нейтральні 202 незалежно від існування акаунта (також за колізій і повторів), акаунт + credential + токен в одній транзакції, лист після коміту у фоні (`platform/mail` над `nodemailer` 10.6.3, лише локальний SMTP — Mailpit; зовнішній — після A-6). Токен 256 біт, 24 год, у БД — лише SHA-256, новіший інвалідує старий, атомарне ідемпотентне погашення; посилання з довіреного `RIFTROOM_PUBLIC_WEB_ORIGIN`, токен у фрагменті, GET нічого не змінює. Локальний список поширених паролів, ліміти в Redis (fail closed), обмеження одночасного Argon2id. Міграція `20261204120000_auth_email_tokens` (expand, FK RESTRICT). Справжня доставка через Mailpit — у CI (Testcontainers). Без сесії під час реєстрації, входу / виходу й web-адаптерів; **конфлікти документів** (сесія до верифікації, BullMQ для листів, `@nestjs/throttler`, `details` у помилці, web-демо) — [§9](implementation/AUTH_REGISTRATION.md#9-конфлікти-документів-і-прийняті-рішення) |
| 6.4 | Backend вхід і вихід, обмежений доступ до верифікації, Redis-ліміти й прогресивна затримка ([AUTH_LOGIN.md](implementation/AUTH_LOGIN.md)). Від’єднання активних сокетів передбачено для 7.1, коли з’явиться realtime. Публічний запуск auth не входить до цього етапу. Злито в `mvp` (#62). |
| 6.5 | **злито в `mvp` (#65)**: backend відновлення пароля, opt-in ([AUTH_PASSWORD_RESET.md](implementation/AUTH_PASSWORD_RESET.md)). `POST /api/auth/password/forgot` (нейтральний 202) і `/password/reset` (200, без cookie й автовходу). Токен 256 біт, purpose `reset_password`, 30 хв, лише SHA-256, одноразовий, посилання з довіреного origin із токеном у фрагменті. Погашення, новий Argon2id-пароль і revoke **усіх** сесій — в одній транзакції; збій Redis/PostgreSQL дає відкат і 503, токен лишається придатним для повтору. Лист «пароль змінено» після коміту. `password_version` і умовний rehash захищають від гонки вхід/скидання. Ліміти в Redis (fail closed). Міграція `20261206100000_auth_password_reset` (expand). |
| 6.6 | **злито в `mvp` (#67, `d95febb`)**: backend списку й завершення сесій, opt-in ([AUTH_SESSIONS.md](implementation/AUTH_SESSIONS.md)). `GET /api/auth/sessions` — лише власні активні сесії: поточна першою, `lastSeenAt`, пристрій лише фіксованими значеннями (без UA/IP/геолокації/токенів), ≤ 50 + `truncated`. `POST /sessions/revoke` — 204 для будь-якого id іншої сесії (чужі й невідомі не розрізняються); id поточної — 400 без змін, поточна завершується лише через logout (повтор після 503 можливий). `POST /sessions/revoke-others` — поточна сесія завжди лишається. Лише підтверджені акаунти (`SessionGuard`); ownership у репозиторії (`user_id` в `UPDATE`). Протокол Redis → PostgreSQL 6.2: збій дає 503 без часткового успіху, повтор успішний. Без міграцій і залежностей; сокети — Stage 7. |
| 6.7 | **злито в `mvp` (#69, `9baa7bf`)** ([WEB_AUTH.md](implementation/WEB_AUTH.md)). Web: другий адаптер `AuthApiPort` над API лише як локальний opt-in (`vite` dev + `VITE_RIFTROOM_AUTH_HTTP=enabled`); демо типове, без змішування й fallback. Новий read-only `GET /api/auth/session` (anonymous / verification_required / authenticated з `{id, handle, displayName}`, no-store, 503 на збій). Guards і restore — лише зі стану сервера; 503 — «недоступно», не guest; unverified — лише resend і вихід; verify/reset за посиланням із fragment без автозапиту, після них стан перечитується; сесії й logout без хибних успіхів; cross-tab через `BroadcastChannel`. Реальний Playwright Web → API → PostgreSQL/Redis/Mailpit у CI (`web-auth-e2e.yml`). Production-guard без змін; без залежностей і міграцій. |

**Критерії приймання:** сценарії S1 і S7 e2e; жодного токена в JS-сховищах (e2e-перевірка); тести безпеки з [SECURITY.md §13](SECURITY.md#13-тести-безпеки) для auth-endpoints.
**Ризики:** доставлюваність листів (SMTP-провайдер — A-6) — не блокує етап завдяки Mailpit.

---

### Stage 7 — Realtime & Presence

| Задача | Зміст |
|---|---|
| 7.1 | BE `platform/realtime`: Socket.IO `/ws`, лише `websocket`, handshake (сесія + Origin), канали `user:` / `session:`, Redis-adapter, rate limit, ack-формат |
| 7.2 | FE `platform/realtime`: **один** `RealtimeClient`, backoff з jitter, типізовані канали, `onReconnect`; `check-singletons` у CI |
| 7.3 | `time.ping` + `ServerClock` (FE) + зсув інстансу до часу Redis (BE) |
| 7.4 | `presence` (Redis, TTL, затримка offline), подія друзям (після Stage 9 — справжні друзі; до того — заглушка порту) |
| 7.5 | Revoke сесії → від'єднання сокетів |

**Статус (усі 7.1–7.5): реалізовано локально в гілці `feat/mvp-stage-7-realtime`, очікує review**, далі одна публікація в `mvp` ([REALTIME.md](implementation/REALTIME.md)).

- **7.1.** `platform/realtime` (сирий `socket.io` 4.8.4 без `@nestjs/websockets`): `/ws` лише `websocket`, Origin до upgrade, cookie → `SessionValidator`, ліміт з'єднань на акаунт у Redis, `user:` / `session:`, ack + Zod + token bucket, повторна перевірка сесій, Redis adapter (брокер з auth infrastructure — B7).
- **7.2.** Один `RealtimeClient` у composition root (backoff з equal jitter, `onConnect({ reconnect })`, `session.ended`). `check-singletons` (F6) у `check:arch` плюс dev-guard. Проксі `/ws` у Vite.
- **7.3.** `ServerTime` ↔ Redis `TIME` (min-RTT), `time.ping`; web `ServerClock`.
- **7.4.** `modules/presence`: ZSET з орендами, пауза 10 с, Lua, sweep з рівно одним повідомленням, TTL на всіх ключах; аудиторія до Stage 9 — «нікому».
- **7.5.** Порт `SessionSockets` у `revokeAll` → `session.ended` + `disconnectSockets` на всіх інстансах; reconnect перевіряє сесію заново.

Перевірено: інтеграційні тести на двох інстансах API зі спільними PostgreSQL/Redis (Testcontainers) і Playwright зі справжнім API. Залежності: `socket.io`, `@socket.io/redis-adapter`, `socket.io-client`, override `ws` 8.23.0 (безпека). Без міграцій. Production-guard без змін; демо без зовнішньої БД.

**Критерії приймання:** одне з'єднання на вкладку (e2e рахує WS-з'єднання при переміщенні віджетів і навігації); чужий Origin відхиляється; інтеграційний тест на **двох** інстансах API зі спільним Redis.
**Ризики:** шторм перепідключень після деплою → backoff з jitter із самого початку.

---

### Stage 8 — Playback & Music (`local-audio`)

| Задача | Зміст |
|---|---|
| 8.1 | Тестове аудіо без ліцензійного ризику (синтезоване власним кодом) і повторюваний імпорт схвалених власником файлів із походженням та правами; зберігання (dev — FS, далі — S3) з HTTP Range |
| 8.2 | BE `music`: порт `MusicProvider`, `ProviderRegistry`, `LocalAudioProvider`, каталог, пошук, `resolvePlayback`, «Вподобане» |
| 8.3 | FE `playback`: `PlaybackEngine` (машина станів), `DriverRegistry`, `HtmlAudioDriver` (поза React), `LocalController`, `PlaybackControlPort`; guard одиничності |
| 8.4 | FE `music`: MusicWidget (три `placement`), пошук, бібліотека, локальна черга |
| 8.5 | Обробка autoplay-блокування й помилок драйвера |

**Статус (усі 8.1–8.5): реалізовано локально в гілці `feat/mvp-stage-8-playback`, очікує рішення власника** ([PLAYBACK_MUSIC.md](implementation/PLAYBACK_MUSIC.md)). Лише з локальним auth opt-in; демо без змін і без звуку. Одна міграція (`music`). CI: наявні `database.yml` (сьома міграція) і `web-auth-e2e.yml` (справжнє відтворення на синтетичних фікстурах), без нових jobs і тригерів.

**Критерії приймання:** MUS-1…6; **e2e-інваріант:** під час 20 переміщень віджетів і навігації `currentTime` аудіо зростає монотонно, аудіоелемент один, `play()` не викликається повторно; unit-тести машини станів.
**Ризики:** права на майбутні треки — імпорт вимагає повної заяви про походження й права, але її правдивість підтверджує людина.

---

### Stage 9 — Social & Profile

**Задачі:** 9.1 дружба й заявки (SOC-1, 2); 9.2 блокування (SOC-3) з `isBlockedEitherWay` для інших модулів; 9.3 presence друзям (SOC-4); 9.4 профілі й аватари (PROF-1, 2; перекодування зображень); 9.5 FE `social` і `profile`; 9.6 доменні події для майбутніх сповіщень.
**Критерії приймання:** сценарій S6 (блокування) покритий тестами політик у кожному вже наявному модулі; presence без «мерехтіння» при reload.
**Ризики:** складність симетричних блокувань — централізувати політику в social.

---

### Stage 10 — Chat

**Задачі:** 10.1 розмови direct / group (CHAT-1, 9); 10.2 надсилання з `clientMessageId`, оптимістичний UI, realtime (CHAT-2, 3); 10.3 редагування / видалення / реакції (CHAT-4, 5); 10.4 typing (CHAT-6); 10.5 прочитання (CHAT-7); 10.6 історія й догрузка після reconnect (CHAT-8); 10.7 картка треку (CHAT-10); 10.8 ChatWidget у трьох `placement`, збереження активної розмови й чернеток при переміщенні.
**Критерії приймання:** сценарій S2 e2e (два користувачі); без дублів при reconnect; заблокований не може писати.
**Ризики:** узгодженість кешу TanStack Query з realtime-подіями → use cases злиття з unit-тестами.

---

### Stage 11 — Playlists

**Задачі:** 11.1 CRUD плейлистів (PL-1, 4); 11.2 позиції з fractional indexing (PL-2); 11.3 співавтори-друзі (PL-3); 11.4 відтворення / у чергу (PL-5).
**Стан (2026-12-25):** 11.1, 11.2 і 11.4 — для власних плейлистів, у межах [редизайну музики](implementation/MUSIC_REDESIGN.md). Немає 11.3 (співавтори) і приватності PL-4.
**Критерії приймання:** сценарій S5; конкурентні переміщення двох співавторів дають стабільний порядок.

---

### Stage 12 — Listening Rooms

| Задача | Зміст |
|---|---|
| 12.1 | BE domain кімнати: ролі, `control_policy`, host migration, машина станів (unit з fake clock) |
| 12.2 | Redis Lua: стан відтворення, `version` / `playbackEpoch` / `queueRevision`, час Redis; integration-тести |
| 12.3 | Команди й черга (ROOM-4, 5) з конкурентністю за [ADR-0004](decisions/0004-playback-architecture.md) |
| 12.4 | Кінець треку: BullMQ delayed job з epoch-guard; write-behind знімка в Postgres; відновлення після втрати Redis |
| 12.5 | Створення, запрошення, join / leave, late join, reconnect (ROOM-1, 2, 3, 9) |
| 12.6 | FE `rooms`: `RoomSyncSource`, `RoomSurface`, жест «Слухати разом»; `SyncController` у `playback` з тест-векторами Stage 2.3 |
| 12.7 | Реакції (ROOM-8), kick / ban (ROOM-10), закриття порожньої кімнати (ROOM-11) |
| 12.8 | **Вимірювання гіпотез** (запас старту, пороги дрейфу, heartbeat, grace) → оновлення ADR-0004 значеннями |

**Критерії приймання:** сценарії S3, S4; e2e два браузерні контексти: розбіжність у межах NFR-SYNC-1; host закриває вкладку → відтворення триває, host мігрує після grace; два інстанси API + рестарт одного; рестарт Redis.
**Ризики:** точність годинника на реальних мережах; поведінка фонових вкладок; autoplay-політики. Етап найризиковіший — допускається розбиття на 12a (без черги й ролей) і 12b.

---

### Stage 13 — Notifications

**Задачі:** 13.1 споживачі подій (social, chat, rooms) → BullMQ → `notifications`; 13.2 WS-доставка в `user:{id}`; 13.3 FE стрічка, бейдж, toast для запрошень; 13.4 «не турбувати».
**Критерії приймання:** NOTIF-1…3; сповіщення не дублюються між вкладками; повторна подія не створює дубль (ідемпотентність job-а).

---

### Stage 14 — Deployment Foundation (паралельно з 8–13)

**Задачі:** 14.1 Dockerfile-и (`turbo prune`, non-root, multi-stage); 14.2 Nginx (TLS, CSP, кешування статики, `/api`, `/ws` upgrade); 14.3 compose для staging / production, blue/green API, окремий крок міграцій; 14.4 бекапи PostgreSQL (WAL-G або pgBackRest) + **тест відновлення**; 14.5 Sentry FE / BE, uptime-перевірки; 14.6 CI/CD у staging з GitHub Environments.
**Критерії приймання:** staging розгортається з `main` автоматично; rollback API за хвилини; відновлення з бекапу перевірене (RPO ≤ 5 хв, RTO ≤ 2 год); CSP без порушень на staging.
**Ризики:** вибір вендорів VPS / S3 / SMTP (рішення власника до старту етапу).

---

### Stage 15 — MVP-α Hardening & закрита бета

**Задачі:** 15.1 a11y-аудит WCAG 2.2 AA; 15.2 performance budgets (NFR-PERF); 15.3 security review + `npm audit`; 15.4 навантажувальний тест кімнат (NFR-SCALE-1); 15.5 метрики продукту (PRODUCT §8); 15.6 документація експлуатації (runbooks).
**Критерії приймання:** усі NFR MVP-α виміряні й виконані або мають затверджені винятки; власник ухвалює запуск бети.

---

### Трек Demo — презентаційний MVP (гілка `mvp`)

**Мета:** робоча презентація ключової ідеї на тих самих модулях, без backend. Повний опис — [MVP.md](MVP.md).
**Залежить від:** Stage 1–4; frontend-частина Stage 8 (`playback`, `music` presentation, `local-audio`-маніфест); frontend-модуль chat зі Stage 10.

> **Стартовий gate виконано частково:** PR #2 уже додав CI для `mvp`, але GitHub не застосовує branch protection у приватному репозиторії на поточному плані. Ризик зафіксовано у [REPOSITORY_GOVERNANCE.md](REPOSITORY_GOVERNANCE.md). До залучення інших учасників власник має прийняти цей ризик або змінити план. Усі PR до `mvp` вимагають зеленого CI і явного схвалення merge; це процедурний, а не технічний захист.

| Задача | Зміст | Куди PR |
|---|---|---|
| D.1 | Контрактні тести портів `AuthApiPort`, `MusicApiPort`, `ChatApiPort`, `ChatRealtimePort` (спільні для мережевих і демо-адаптерів) | `dev` |
| D.2 | Демо-адаптери (`DemoAuthAdapter`, `LocalAudioCatalogAdapter`, `DemoChatAdapter`) у `modules/*/infrastructure/demo/` + правило F9 | `dev` |
| D.3 | Демо-збірка (`VITE_APP_MODE=demo`, `adapters.demo.ts`), перевірка відсутності демо-коду в production-бандлі | `dev` |
| D.4 | Демо-контент: маніфест легальних треків з атрибуцією, демо-розмови, екран «Про демо», позначка «Демо-режим» | `mvp` |
| D.5 | E2E-сценарій презентації й інваріант «музика не переривається» на демо-збірці | `mvp` |
| D.6 | Після готовності першої версії — один reviewed PR `mvp → dev` за [MVP.md §8](MVP.md#8-git-workflow--mvp-first-далі-dev) | `dev` |

**Критерії приймання:** [MVP.md §7](MVP.md#7-критерії-приймання-demo).
**Ризики:** розходження `mvp` і `dev`; спокуса обійти архітектуру «для демо» — ті самі правила CI на `mvp`.

---

### Трек R — Production-провайдер музики

**Задачі:** R.1 дослідження кандидатів за критеріями [ADR-0004 §10](decisions/0004-playback-architecture.md#10-дослідження-production-провайдера-окремий-adr-пізніше); R.2 юридична консультація щодо синхронного групового прослуховування; R.3 технічний прототип драйвера обраного кандидата (capabilities, точність); R.4 ADR провайдера; R.5 інтеграція (після MVP-α).
**Критерії приймання:** ADR з посиланнями на актуальні умови використання й результатами прототипу; рішення власника.
**Ризик:** жоден провайдер не дозволяє бажаний сценарій → продуктове рішення (ліцензовані власні каталоги, лише `local-audio`-подібні джерела, зміна концепції кімнат).

## 4. Тести й CI по етапах (накопичувально)

| З етапу | Що додається в CI |
|---|---|
| 1 | `npm ci`, lint, typecheck, unit, build, `check:arch` (G-правила), заборона pnpm/yarn/bun-артефактів |
| 2 | snapshot контрактів, фікстури-порушення L / F / B, `check-singletons`, тест-вектори часу кімнати |
| 3 | Storybook build + axe для всіх stories, контраст токенів, CSP-перевірка UI (✅ build, axe і контраст уже в CI з UI tooling — у задачах Build і Unit Tests; CSP — ні) |
| 4 | Playwright (Chromium + WebKit + Firefox) для Workspace і Auth на fake-адаптерах |
| 5 | Testcontainers (PostgreSQL, Redis), `check-prisma-boundaries`, міграції з нуля |
| 6 | тести безпеки auth, e2e S1 / S7 з реальним API (з 6.1–6.2 — інтеграційні тести `users` / `auth` на PostgreSQL 18 + Redis у Testcontainers, оновлення з даними Stage 5, B2) |
| 7 | realtime-інтеграція на двох інстансах API |
| 8 | e2e-інваріант «музика не переривається» |
| 10–13 | e2e S2, S5, S6; два користувачі |
| 12 | e2e S3 / S4 у двох контекстах браузера, вимір дрейфу, хаос-тести (рестарт інстансу, Redis) |
| 14 | збірка Docker-образів, deploy у staging, smoke після деплою |
| 15 | навантажувальні тести (за розкладом, не в кожному PR) |

## 5. Ризики проєкту

| Ризик | Ймовірність | Вплив | Пом'якшення |
|---|---|---|---|
| Ліцензії / ToS музичних провайдерів не дозволяють синхронне прослуховування | висока | критичний для публічного запуску | трек R з першого дня; архітектура не прив'язана до провайдера; MVP-α на `local-audio` |
| Точність синхронізації на реальних мережах і пристроях | середня | високий | гіпотези з вимірюванням, телеметрія дрейфу, `precise`-провайдер для тестів |
| Autoplay-політики й фонові вкладки браузерів | висока | середній | жест «Слухати разом», стан `blocked`, e2e фонових вкладок |
| npm 12 linked-стратегія / Turborepo несумісні | середня | середній | спайк 1.4, fallback hoisted + G8 |
| Середовище розробки нижче мінімальних версій (Node < 22.22 / npm < 12) | висока | блокує Stage 1 | оновлення Node і npm до старту (рішення A-9) |
| `mvp` і `dev` ведуться як два паралельні продукти | середня | середній | один фінальний PR `mvp → dev` та перехід усіх нових задач у `dev` за [MVP.md §8](MVP.md#8-git-workflow--mvp-first-далі-dev) |
| Demo сприймається як готовий продукт | середня | середній | позначка «Демо-режим», чесна презентація ([MVP.md §4](MVP.md#4-критичні-вимоги)) |
| Docker недоступний для розробки | невідомо | блокує Stage 5 | вирішити до Stage 5 |
| Розмивання меж модулів з часом | середня | високий | обов'язкові правила CI з Stage 1, фікстури-порушення |
| Обсяг MVP завеликий для однієї людини | висока | високий | вузькі задачі, віхи з демонстраціями, можливість зрізати Playlists / Notifications до мінімуму |
| Redis як критична залежність кімнат | середня | високий | AOF, noeviction, знімки в Postgres, моніторинг пам'яті |
| Ліцензія Redis 8 | низька | середній | Valkey як сумісна альтернатива |
| Бібліотеки UI, що порушують суворий CSP | середня | низький | перевірка в Stage 3, nonce як запасний варіант |
| Prisma dist-tag `latest` = RC | висока, якщо не пінити | середній | точний пін 7.10.1, перевірка в `check-workspace-deps` |

## 6. Визначення «готово» для будь-якої задачі

- Код відповідає правилам [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md); `check:arch` зелений.
- **Перевірки — разом із кодом.** Якщо задача вперше додає код, якого стосується ще не реалізоване правило з [PROJECT_STRUCTURE.md §3.5](PROJECT_STRUCTURE.md#35-стан-перевірок-після-stage-1) (наприклад, перший модуль → F2 / F3b / L4 / L7; `packages/ui` → G5 / G9; `PlaybackEngine` → F6 / F8; Prisma → B5 / B6), той самий PR реалізує це правило, додає фікстуру-порушення і оновлює таблицю §3.5. Код без відповідної перевірки не вважається готовим.
- Тести на бізнес-інваріанти задачі (unit для domain / use cases; integration / e2e — для критичних сценаріїв).
- Доступність перевірена (axe, клавіатура) для змін UI.
- Документація й ADR оновлені, якщо змінилось рішення.
- PR невеликий, зрозумілий, з описом і зеленим CI.
