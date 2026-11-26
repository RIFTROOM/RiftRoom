# RIFTROOM

**Соціальна музична платформа, де музика й спілкування — один досвід.**

Слухайте разом із друзями в Listening Rooms, де всі чують ту саму секунду треку. Пишіть одне одному, не зупиняючи музику. Перемикайтесь між чатом і плеєром у Dynamic Workspace: модуль «переїжджає» в центр екрана, а музика грає далі.

> RIFTROOM — це не копія Spotify, Discord чи Telegram. Це власний простір, у якому музика, розмова й спільне прослуховування рівноправні.

**RIFTROOM створюється з нуля.** Це новий репозиторій із чистою Git-історією. Попередня реалізація збережена в [RiftRoom-legacy](https://github.com/RIFTROOM/RiftRoom-legacy) лише як джерело вимог і попередніх рішень (див. [LEGACY_REVIEW.md](docs/LEGACY_REVIEW.md)). Старий код, його Git-історія, конфігурація Module Federation і файли pnpm сюди не переносяться.

## Статус проєкту

**Stage 0 завершено:** ADR-0001…0004 reviewed, документацію злито в `dev` через PR #1. **Поточний фокус — MVP-first:** початковий робочий RIFTROOM розробляється в `mvp`.

- **Stage 1 (Monorepo & Toolchain Foundation)** — технічний фундамент: npm Workspaces + Turborepo, `apps/web` (React + Vite, тимчасовий екран фундаменту), `apps/api` (NestJS, `GET /api/health`), `packages/contracts`, `packages/config`, архітектурні перевірки й CI. Продуктових функцій (Auth, Workspace, Music, Chat) **ще немає** — вони з'являються в наступних етапах MVP.
- **UI tooling** — інструменти дизайн-системи: `packages/ui` (Tailwind CSS 4, токени на холодному cyan — рішення D-1, базові shadcn/ui-примітиви, Radix, lucide, Motion, self-hosted Inter), `apps/storybook` (a11y- і story-тести в Chrome), 3D-стек Infinite Rift (Three.js / React Three Fiber / drei) із WebGL smoke test. Дизайн-система **ще не завершена** — фон, шрифти, `Rift` і `WorkspaceFrame` попереду. Деталі — [UI_TOOLING.md](docs/implementation/UI_TOOLING.md).
- Результати перевірки npm 12 / Turborepo — [STAGE_1_SPIKE.md](docs/implementation/STAGE_1_SPIKE.md).
- Відкриті питання — у розділі «Відкриті питання» кожного документа (префікси **P-**, **D-**, **A-**, **PB-**, **S-**, **M-**).

## Основні можливості (ціль продукту)

| | |
|---|---|
| **Music** | пошук, відтворення, черга, бібліотека, підтримка різних провайдерів через адаптери |
| **Playlists** | особисті й спільні плейлисти з друзями |
| **Chat** | особисті й групові чати в реальному часі: реакції, редагування, typing, статус прочитання, історія |
| **Listening Rooms** | синхронне прослуховування, спільна черга, ролі host / co-host / listener, realtime-реакції, перепідключення без втрати стану |
| **Social** | друзі, заявки, блокування, presence, профілі, сповіщення |
| **Auth** | реєстрація, вхід, верифікація email, відновлення пароля, керування сесіями |
| **Dynamic Workspace** | ліворуч — ChatWidget і MusicWidget, праворуч — активний модуль або чорний простір із неоновим розломом |

Обсяг MVP і майбутні можливості — [PRODUCT.md](docs/PRODUCT.md). Перша робоча версія (гілка `mvp`) — [MVP.md](docs/MVP.md).

## Принципи архітектури

- **Modular Monolith + Hexagonal Architecture (Ports & Adapters)** — і на frontend, і на backend.
- **Один frontend** (React + TypeScript + Vite) і **один backend** (NestJS). Без Micro-Frontends, Module Federation і мікросервісів.
- **Domain не знає фреймворків.** Бізнес-правила (синхронізація кімнат, компонування Workspace, членство в чатах) тестуються без React, Nest, мережі й БД.
- **Один `PlaybackEngine` і одне WebSocket-з'єднання на вкладку** — створюються composition root поза React; переміщення віджетів не може зупинити музику.
- **Сервер — джерело правди** для прав доступу й стану кімнат (server-authoritative синхронізація з часом Redis).
- **Межі перевіряє CI**, а не лише code review.
- **npm Workspaces** з одним кореневим `package-lock.json` і **Turborepo** для збірки й перевірок.
- **Безпека за замовчуванням:** серверні HttpOnly cookie-сесії, жодних токенів у браузерних сховищах, суворий CSP.

## Структура monorepo (ціль; зараз створено `apps/web`, `apps/api`, `apps/storybook`, `packages/contracts`, `packages/ui`, `packages/config`)

```
RiftRoom/
├─ apps/
│  ├─ web/          @riftroom/web        React-застосунок: app/ (composition root) · platform/ · modules/*
│  ├─ api/          @riftroom/api        NestJS: platform/ · modules/* (domain · application · infrastructure · inbound)
│  └─ storybook/    @riftroom/storybook  дизайн-система (лише dev)
├─ packages/
│  ├─ contracts/    @riftroom/contracts  Zod-контракти REST і WebSocket
│  ├─ ui/           @riftroom/ui         токени, shadcn/ui-примітиви, Rift, WorkspaceFrame
│  └─ config/       @riftroom/config     tsconfig, oxlint, prettier, vitest
├─ tests/e2e/       @riftroom/e2e        Playwright
├─ infrastructure/  docker, nginx, deployment
├─ scripts/         перевірки репозиторію й архітектури (зараз — verify-repository.mjs)
└─ docs/
```

Детально — [PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md).

## Документація

| Документ | Зміст |
|---|---|
| [PRODUCT.md](docs/PRODUCT.md) | vision, користувачі, сценарії, MVP, функціональні й нефункціональні вимоги |
| [MVP.md](docs/MVP.md) | перша робоча версія (гілка `mvp`): обсяг, backlog, критерії готовності, перехід до `dev` |
| [DESIGN.md](docs/DESIGN.md) | Dark Minimalism + Neon Rift, Auth, Dynamic Workspace, accessibility, responsive |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | схема системи, гексагон, frontend, backend, дані, потоки, real-time, playback, deployment |
| [PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md) | дерево каталогів, анатомія модулів, правила імпортів, приклади use cases |
| [TECH_STACK.md](docs/TECH_STACK.md) | перевірені версії, npm Workspaces, Turborepo, сумісність, альтернативи |
| [SECURITY.md](docs/SECURITY.md) | сесії, авторизація, WebSocket, API, CSP, секрети, ланцюжок постачання |
| [ROADMAP.md](docs/ROADMAP.md) | етапи, залежності, критерії приймання, тести й CI, ризики, віхи |
| [LEGACY_REVIEW.md](docs/LEGACY_REVIEW.md) | що взято з попередньої версії, що відкинуто й чому |
| [decisions/](docs/decisions/README.md) | Architecture Decision Records |
| [REPOSITORY_GOVERNANCE.md](docs/REPOSITORY_GOVERNANCE.md) | гілки, CI, ruleset-и, правила безпеки репозиторію |
| [CONTRIBUTING.md](CONTRIBUTING.md) | правила внеску |

## Локальний запуск

Потрібні **Node.js 26.13.1** (`.nvmrc`) і **npm 12.2.x** (`packageManager`). Node 26 постачається з npm 11, тому npm 12 встановлюється окремо, наприклад через менеджер версій Node (nvm, fnm, volta) і `npm install --global npm@12.2.3` у його оточенні. `engine-strict=true` у `.npmrc` не дасть встановити залежності на старших версіях.

```sh
npm ci
```

```sh
npm run dev
```

| Що | Адреса |
|---|---|
| Web (Vite) | http://localhost:5173 — проксіює `/api/*` на API |
| API (NestJS) | http://localhost:3000/api/health → `{"status":"ok","service":"riftroom-api"}` |

Один застосунок: `npm run dev --workspace @riftroom/web` або `--workspace @riftroom/api`.

| Змінна | Типово | Що робить |
|---|---|---|
| `RIFTROOM_API_PORT` | `3000` | порт API; проксі Vite іде за ним автоматично |
| `RIFTROOM_API_PROXY_TARGET` | `http://localhost:$RIFTROOM_API_PORT` | повна адреса API для проксі Vite |

Загальну змінну `PORT` застосунки **ігнорують**: її часто задають IDE та preview-інструменти для іншого процесу, і раніше через неї NestJS і Vite конфліктували за один порт.

Storybook (дизайн-система, лише dev):

```sh
npm run storybook
```

| Що | Адреса / результат |
|---|---|
| Storybook | http://localhost:6006 |
| `npm run build:storybook` | статична збірка в `apps/storybook/storybook-static/` |

Story-тести (`npm run test`) запускаються в **системному Google Chrome** (Vitest browser mode, Playwright `channel: 'chrome'`) — Chrome має бути встановлений; Playwright-браузери окремо не завантажуються.

## Перевірки

Ті самі команди виконує CI (`.github/workflows/ci.yml`):

| Команда | Що робить |
|---|---|
| `npm run build` | збірка всіх workspace-ів через Turborepo (з кешем), включно зі статичним Storybook |
| `npm run build:storybook` | лише Storybook |
| `npm run lint` | oxlint у кожному workspace |
| `npm run typecheck` | TypeScript у кожному workspace |
| `npm run test` | Vitest (web, api, contracts, ui), тести пресетів `config` і stories Storybook у Chrome з axe |
| `npm run check:arch` | dependency-cruiser (правила [PROJECT_STRUCTURE.md §3](docs/PROJECT_STRUCTURE.md#3-правила-імпортів)), узгодженість workspace-залежностей, тести правил на навмисних порушеннях |
| `npm run verify` | політика npm, lockfile, заборонені pnpm/yarn/bun-файли, `workspace:` і Module Federation |
| `npm audit --omit=dev --audit-level=high` | вразливості production-залежностей |

CI-задачі: **Repository**, **Security**, **Lint**, **Typecheck**, **Unit Tests**, **Build**, **Architecture Checks**. Браузерні e2e-тести (Playwright) з'являться разом із першими користувацькими сценаріями і **не заявляються** як наявні.

## Git workflow

- `main` — стабільна гілка; зміни лише з `dev` окремим reviewed PR після успішних перевірок.
- `mvp` — **поточна інтеграційна гілка**: всі MVP feature/fix/chore PR спрямовуємо сюди.
- `dev` — розвиток після MVP. Після стабілізації переносимо MVP **одним reviewed PR `mvp → dev`**, потім нові PR спрямовуємо до `dev`.
- Робочі гілки: `feat/*`, `fix/*`, `docs/*`, `chore/*`; для MVP — `feat/mvp-*`, `fix/mvp-*`.
- `main` не змінюємо до окремо схваленого релізу. Ніяких автоматичних merge.
- Conventional Commits. Жодних автоматичних merge між `dev`, `mvp` і `main`, жодного автоматичного production-деплою.

Детально — [CONTRIBUTING.md](CONTRIBUTING.md) і [REPOSITORY_GOVERNANCE.md](docs/REPOSITORY_GOVERNANCE.md).

## Ключові ризики

Повний перелік — [ROADMAP.md §5](docs/ROADMAP.md#5-ризики-проєкту).

- **Ліцензії музичних провайдерів** можуть не дозволяти синхронне групове прослуховування. Production-провайдер не обрано; розробка й Demo працюють на тестовому `local-audio` з легальними файлами.
- **Точність синхронізації й autoplay-політики браузерів** перевіряються вимірюваннями, а не припущеннями.
- **Чиста історія:** локальні клони старого прототипу можуть мати `origin`, що вказує на цей репозиторій. Не пушити з них.

## Ліцензія

Не визначено (рішення власника).
