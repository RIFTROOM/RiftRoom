# RIFTROOM — технологічний стек

> **Статус:** Stage 0. Версії **перевірено 2026-11-24** за npm registry (`npm view <pkg> dist-tags`, `peerDependencies`, `engines`), nodejs.org (`dist/index.json`) і Docker Hub. Нічого не встановлювалось.
> Версії **не вважаються затвердженими**, доки Stage 1 не підтвердить їх реальною збіркою; перед Stage 1 перевірку слід повторити (вони старіють).
> Рішення про monorepo — [ADR-0002](decisions/0002-npm-workspaces.md).

## 1. Runtime і менеджер пакетів

| Що | Версія | Обґрунтування й обмеження |
|---|---|---|
| **Node.js** | **26.13.1** (Active LTS «Lithium», 2026-11-10) | найсуворіші мінімальні вимоги стеку: npm 12 — `^22.22.2 \|\| ^24.15.0 \|\| >=26`; React Router 8.5 — `>=22.22.0`; Testcontainers 12 — `>=22.22`; Vitest 5 — `^22.12 \|\| ^24 \|\| >=26`. Node 26 LTS задовольняє всі з запасом і має найдовшу підтримку |
| `engines.node` | `^26.13.0` | один мажор для dev, CI і Docker; `engine-strict=true` у `.npmrc` |
| `.nvmrc` | `26.13.1` | точна версія для відтворюваності |
| **npm** | **12.2.3** (2026-11-18) | обґрунтування й статус перевірки механізмів (лише документовано, не перевірено практично) — [ADR-0002 §3–5](decisions/0002-npm-workspaces.md#3-можливості-npm-12-що-підтверджено-а-що-ні). Node 26.13.1 постачається з npm **11.20.0**, тож npm 12 встановлюється окремо (`npm install -g npm@12.2.3`); Corepack не можна вважати доступним за замовчуванням у нових версіях Node — перевірити в Stage 1 |
| `packageManager` | `npm@12.2.3` | потрібне Turborepo для визначення менеджера пакетів; документує версію |
| **Turborepo** | **2.11.13** (2026-11-18) | регресії, через які стара версія пінила 2.11.10 (vercel/turborepo#15044 — `git ls-files` без git; #15006 — лише pnpm lockfile v13), закриті 2026-11-17. Сумісність з npm 12 і `install-strategy=linked` — **спайк Stage 1** |
| **TypeScript** | **6.0.3** | тег `latest` — 7.0.2, але `@nestjs/cli@12.0.15` залежить від `typescript ~6.0.2`. Одна версія TS для всього monorepo, щоб `contracts` компілювався однаково для FE і BE. TS 7 (нативний компілятор) — окремим ADR, коли його підтримає Nest CLI |

**Увага:** середовище, у якому готувалась документація, мало Node **22.18.0** і npm **10.9.3** — це **нижче мінімуму** стеку (22.22 / npm 12). Оновлення Node і npm — передумова Stage 1.

### Поточний фундамент репозиторію і розбіжності

Розбіжності фундаменту `dea055a` з цільовими версіями **усунено в Stage 1** (гілка `chore/mvp-monorepo-foundation`):

| Файл | Було | Стало (Stage 1) |
|---|---|---|
| `.nvmrc` | `22` | `26.13.1` |
| `package.json` → `engines` | `node >=22.12.0`, `npm >=10` | `node ^26.13.0`, `npm ^12.2.0` (+ `engine-strict=true` у `.npmrc`) |
| `package.json` → `packageManager` | відсутнє | `npm@12.2.3` |
| `package.json` → `workspaces` | `apps/*`, `packages/*` | без змін; `tests/*` додається разом із першим e2e-workspace |
| `.npmrc` | відсутній | `install-strategy=linked`, `strict-allow-scripts=true`, `allow-git=none`, `allow-remote=none` ([ADR-0005](decisions/0005-npm-install-strategy.md)) |
| `.github/workflows/ci.yml` | `Repository`, `Security`, actions `@v4` | + `Lint`, `Typecheck`, `Unit Tests`, `Build`, `Architecture Checks`; `actions/checkout` v7.0.1 і `actions/setup-node` v7.1.0, закріплені за SHA; npm 12.2.3 у кожній задачі |

Рішення A-9: **Node 26 LTS** підтверджено практично — уся ланка інструментів Stage 1 працює на 26.13.1 ([STAGE_1_SPIKE.md](implementation/STAGE_1_SPIKE.md)).

### Підтверджено практично в Stage 1

| Пакет | Версія в lockfile | Де |
|---|---|---|
| `turbo` | 2.11.13 | корінь |
| `typescript` | 6.0.3 | корінь, усі workspace-и |
| `dependency-cruiser` | 18.9.0 | корінь |
| `react`, `react-dom` | 19.3.1 | web |
| `vite` | 8.3.8 | web |
| `@vitejs/plugin-react` | 6.3.0 | web |
| `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `@nestjs/testing` | 12.6.0 | api (NestJS 12 — ESM-пакети, API зібрано як ESM з `module: NodeNext`) |
| `@nestjs/cli` | 12.0.15 | api |
| `zod` | 4.6.7 | contracts |
| `vitest` | 5.1.1 | web, api, contracts (Nest DI у тестах — через `oxc.decorator.emitDecoratorMetadata`, без SWC) |
| `jsdom` / `@testing-library/react` / `@testing-library/dom` | 31.0.1 / 16.3.3 / 10.4.2 | web |
| `oxlint` | 1.95.0 | усі workspace-и з кодом |

Кожен пакет присутній у lockfile в **одній** версії.

### Підтверджено практично: UI tooling (2026-11-25)

Встановлено й перевірено збіркою, тестами та в браузері (гілка `chore/mvp-ui-tooling`, деталі — [UI_TOOLING.md](implementation/UI_TOOLING.md)):

| Пакет | Версія в lockfile | Де |
|---|---|---|
| `tailwindcss`, `@tailwindcss/vite` | 4.3.5 | ui (peer), web, storybook |
| `lucide-react` | 1.79.0 | ui (1.80.0 вийшла в день встановлення — свідомо не взята) |
| `class-variance-authority` / `clsx` / `tailwind-merge` | 0.7.1 / 2.1.1 / 3.7.1 | ui |
| `@radix-ui/react-slot` / `-avatar` / `-separator` / `-tooltip` | 1.5.0 / 1.3.1 / 1.2.0 / 1.4.1 | ui — лише примітиви доданих компонентів (не `radix-ui`, див. UI_TOOLING §4) |
| `motion` | 14.14.0 | ui (вхід `@riftroom/ui/motion`) |
| `tw-animate-css` | 1.4.0 | ui (анімації shadcn Tooltip) |
| `@fontsource-variable/inter` | 5.3.0 | ui (self-hosted, з кирилицею) |
| `storybook`, `@storybook/react-vite`, `@storybook/addon-a11y`, `@storybook/addon-vitest` | 10.6.8 | storybook (10.6.9 вийшла в день встановлення — свідомо не взята) |
| `@vitest/browser`, `@vitest/browser-playwright` | 5.1.1 | storybook |
| `playwright` | 1.65.1 | storybook (браузер — системний Chrome, `channel: 'chrome'`; завантаження браузерів не потрібне) |
| `shadcn` (CLI) | 4.23.0 | не залежність: `npx shadcn@4.23.0` |

Prisma 7.10.1 (`prisma`, `@prisma/client`, `@prisma/adapter-pg`) встановлено в `@riftroom/api` у Stage 5.3a; `nestjs-cls` 7.0.2, `@nestjs-cls/transactional` 4.0.2, `@nestjs-cls/transactional-adapter-prisma` 2.0.2 — у Stage 5.3c (точні піни з §3, хоча registry вже має 7.1.0 / 4.0.4 / 2.0.4; install-скриптів немає, `allowScripts` не змінено). `ioredis` 6.1.0 — у Stage 5.4 (точний пін з §3, хоча registry вже має 6.1.1; install-скриптів немає ні в нього, ні в залежностей, `allowScripts` не змінено); `helmet` 8.3.0 — у Stage 5.4 (2/2), точний пін з §3, без залежностей і install-скриптів. `socket.io` 4.8.4 і `@socket.io/redis-adapter` 8.3.0 (API), `socket.io-client` 4.8.4 (web; API — dev для інтеграційних тестів) — у Stage 7 (точні піни з §3; install-скриптів немає, `allowScripts` не змінено; `@nestjs/websockets` / `@nestjs/platform-socket.io` не потрібні — шлюз на сирому `socket.io`, [REALTIME.md](implementation/REALTIME.md)). TanStack Query, `@storybook/addon-docs` **ще не встановлені** — їхні версії в розділах нижче лишаються перевіреними лише за registry.

## 2. Frontend (`apps/web`, `packages/ui`)

| Пакет | Версія | Примітки (перевірені peer/engines) |
|---|---|---|
| `react`, `react-dom` | 19.3.1 | |
| `vite` | 8.3.8 | engines `^20.19.0 \|\| >=22.12.0` |
| `@vitejs/plugin-react` | 6.3.0 | peer `vite ^8.0.0` ✓ |
| `react-router` | 8.5.2 | **встановлено** (Stage 4 PR A, точна версія; 8.5.3 вийшла за день до встановлення — не взята); data mode; peer `react >=19.2.7` ✓, engines `node >=22.22.0` ✓ |
| `@tanstack/react-query` | 5.108.4 | peer `react ^18 \|\| ^19` ✓ |
| `zustand` | 5.1.0 | **встановлено** (Stage 4 PR B, точна версія); `zustand/vanilla` в application (L4) і `useStore` в presentation (L8) |
| `tailwindcss`, `@tailwindcss/vite` | 4.3.5 | CSS-first конфігурація; ✅ встановлено |
| `shadcn` (CLI) | 4.23.0 | **інструмент**, запускається через `npx shadcn@4.23.0`; компоненти копіюються в `packages/ui`. ✅ перевірено: CLI генерує імпорти `cn` і `radix-ui`, які нормалізуються ([UI_TOOLING.md §4](implementation/UI_TOOLING.md#4-shadcnui)) |
| `@radix-ui/react-*` | slot 1.5.0, avatar 1.3.1, separator 1.2.0, tooltip 1.4.1 | ✅ встановлено лише примітиви доданих компонентів. Єдиний пакет `radix-ui` 1.8.1 свідомо **не** використовується |
| `lucide-react` | 1.79.0 | іконки; ✅ встановлено |
| `class-variance-authority` | 0.7.1 | варіанти компонентів (стандарт shadcn) |
| `tailwind-merge` | 3.7.1 | `cn()` |
| `socket.io-client` | 4.8.4 | має збігатися мажором із сервером |
| `motion` | 14.14.0 | ✅ встановлено в `ui` (окремий вхід `@riftroom/ui/motion`, `MotionConfig` з токенами й reduced-motion). Вибір FLIP vs View Transitions для Workspace — усе ще спайк Stage 4 |
| `tw-animate-css` | 1.4.0 | ✅ CSS-анімації shadcn (`animate-in`, `fade-in` …) |
| `@fontsource-variable/inter` | 5.3.0 | ✅ self-hosted Inter Variable з кирилицею. З PR A Stage 3 — файли з осями `wght` + `opsz` і `font-optical-sizing: auto` (**D-3 = B**, затверджено 2026-11-25): Display-зріз на великих розмірах, +36 kB (latin + cyrillic). Mono — за потреби пізніше |
| `three` | 0.187.0 | ~~видалено~~ Stage 4.6 (D-16, розлом знято); історично: Infinite Rift (PR C): 3D-hero у `packages/ui/src/rift`, лише через `import()`; lazy-чанк 242.6 kB gzip; нових залежностей PR C не додав; з drei використано лише `PerformanceMonitor` |
| `@react-three/fiber` | 9.8.2 | ~~видалено~~ Stage 4.6; peer `react >=19 <19.4` (React 19.3.1 ✓) — **оновлення React до 19.4 заблоковане**, доки fiber не розширить діапазон |
| `@react-three/drei` | 10.7.9 | ~~видалено~~ Stage 4.6; peer fiber ^9, three >=0.159. Тягне `stats-gl` (override, §10) і `tunnel-rat` (phantom `react`, обхід — `resolve.dedupe`) |
| `@types/three` | 0.187.0 | ~~видалено~~ Stage 4.6; |
| `@sentry/react` | 11.17.0 | |

## 3. Backend (`apps/api`)

| Пакет | Версія | Примітки |
|---|---|---|
| `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-express`, `@nestjs/websockets`, `@nestjs/platform-socket.io` | 12.6.0 | `StandardSchemaValidationPipe` і `StandardSchemaSerializer` присутні в `@nestjs/common@12.6.0` (перевірено за вмістом пакета) — валідація Zod 4 без class-validator |
| `@nestjs/cli` | 12.0.15 | залежність `typescript ~6.0.2` → визначає версію TS |
| `prisma`, `@prisma/client`, `@prisma/adapter-pg` | **7.10.1 (точний пін)** | **увага:** dist-tag `latest` пакета `prisma` зараз вказує на `8.0.0-rc.35`. `npm install prisma` без версії встановить RC. Пінимо 7.10.1; engines `^20.19 \|\| ^22.12 \|\| >=24` |
| `socket.io` | 4.8.4 | |
| `@socket.io/redis-adapter` | 8.3.0 | peer `socket.io-adapter ^2.5.4` |
| `ioredis` | 6.1.0 | |
| `bullmq` | 6.7.8 | **реальна потреба з'являється в Stage 12 (Rooms)** (кінець треку). Листи auth у Stage 6.3 надсилаються без BullMQ (job зберігав би токен у відкритому вигляді в Redis) — [AUTH_REGISTRATION.md §9](implementation/AUTH_REGISTRATION.md#9-конфлікти-документів-і-прийняті-рішення) |
| `@nestjs/bullmq` | 12.0.2 | peer `bullmq ^…\|\| ^6`, Nest `^12` ✓ |
| `@nestjs/throttler` | 6.8.0 | peer Nest `^12` ✓; Redis-сховище лімітів |
| `nestjs-cls` | 7.0.2 | |
| `@nestjs-cls/transactional` | 4.0.2 | peer Nest `>=10 <13` ✓ |
| `@nestjs-cls/transactional-adapter-prisma` | 2.0.2 | peer `prisma >4 <9`, `@prisma/client >4 <9` ✓ |
| Argon2id | **`@node-rs/argon2` 2.2.2 (точний пін) — обрано в Stage 6.2** | бінарники через optional-залежності `@node-rs/argon2-<platform>` без install-скриптів, runtime-залежностей немає, MIT, SLSA provenance; `npm ci` зі строгою політикою npm 12 — ✓, `npm audit` — 0. Реальні hash / verify: macOS arm64 (локально) і Linux x64 glibc (CI) ✓; **musl (Alpine) не перевірено** — разом із Docker-образом (Stage 14). `argon2` 0.45.2 відхилено: потребує install-скрипта (node-gyp / prebuild) — [USERS_AUTH_FOUNDATION.md §7](implementation/USERS_AUTH_FOUNDATION.md#7-вибір-node-rsargon2-222-і-його-перевірка) |
| `nodemailer` | **10.6.3 (точний пін) — додано в Stage 6.3** | SMTP-клієнт для `platform/mail` (B8: лише там). MIT-0, без runtime-залежностей, власні типи, SLSA provenance, без install-скриптів; `npm audit` — 0, `npm ci` зі строгою політикою — ✓. Використовується лише з локальним SMTP (Mailpit) до вибору провайдера (A-6) — [AUTH_REGISTRATION.md §7](implementation/AUTH_REGISTRATION.md#7-доставка-листів) |
| `pino` / `nestjs-pino` | 10.4.0 / 5.3.2 | redact секретів |
| `helmet` | 8.3.0 | |
| `@sentry/nestjs` | 11.17.0 | peer Nest `^12` ✓ |

## 4. Shared

| Пакет | Версія | Примітки |
|---|---|---|
| `zod` | 4.6.7 | єдине джерело транспортних контрактів; `z.toJSONSchema` для snapshot-тестів контрактів |

## 5. Тестування

| Пакет | Версія | Примітки |
|---|---|---|
| `vitest` | 5.1.1 | peer `vite ^6.4 \|\| ^7 \|\| ^8` ✓ |
| `@testing-library/react` | 16.3.3 | |
| `msw` | 3.0.7 | мок HTTP у тестах presentation (має postinstall для service worker — рішення в `allowScripts` або ручне копіювання worker-а) |
| `@playwright/test` | 1.65.1 | **встановлено** (Stage 4 PR C, `apps/web` E2E): системний Chrome (`channel: 'chrome'`, як Storybook) замість контейнера — завантаження браузерів не потрібне; `axe-core` 4.14.1 (dev) для перевірок доступності в E2E |
| `testcontainers` | 12.2.2 | **встановлено** (Stage 5.5, `devDependencies` `@riftroom/api`, точний пін): engines `node >= 22.22` ✓; лише `GenericContainer` з образами `compose.dev.yml` — пакети `@testcontainers/*` не потрібні. Потрібен Docker-сумісний runtime: у CI — GitHub-hosted runners, локально — `npm run test:containers` за наявності Docker ([API_MODULE_TEMPLATE.md](implementation/API_MODULE_TEMPLATE.md)). Транзитивні install-скрипти заборонено (§9), `glob` — override (§10) |
| `storybook`, `@storybook/react-vite`, `@storybook/addon-a11y`, `@storybook/addon-vitest` | 10.6.8 | ✅ встановлено в `apps/storybook`; `@storybook/react-vite` peer `vite ^…\|\| ^8`, `react ^19`; `addon-vitest` peer `vitest ^4 \|\| ^5` ✓. `@storybook/addon-docs` — з першими MDX-foundations |
| `@radix-ui/react-label` / `-checkbox` / `-switch` / `-dialog` / `-popover` / `-dropdown-menu` / `-slider` / `-scroll-area` / `-toast` | 2.1.17 / 1.4.1 / 1.4.1 / 1.3.1 / 1.3.1 / 2.2.1 / 1.6.1 / 1.4.0 / 1.3.1 | ✅ Stage 3 PR A — ті самі версії, що в наборі `radix-ui@1.8.1`; лише примітиви доданих компонентів |
| `@storybook/addon-docs` | 10.6.8 | ✅ Stage 3 PR A — MDX foundations; без install-скриптів |
| `@testing-library/user-event` | 14.6.13 | ✅ Stage 3 PR A — клавіатурні unit-тести примітивів (`ui`) |
| `@vitest/browser`, `@vitest/browser-playwright` / `playwright` | 5.1.1 / 1.65.1 | ✅ story-тести в Chrome; без install-скриптів і без завантаження браузерів |
| `@axe-core/playwright` | не встановлено | не потрібен: E2E вставляє `axe-core` (4.14.1) напряму — на одну залежність менше (Stage 4 PR C) |

## 6. Tooling

| Пакет | Версія | Примітки |
|---|---|---|
| `oxlint` | 1.95.0 | загальний лінтинг, правила React hooks, `no-restricted-imports` для імен (L5) |
| `prettier` | 3.10.1 | форматування |
| `dependency-cruiser` | 18.9.0 | архітектурні правила ([PROJECT_STRUCTURE.md §3](PROJECT_STRUCTURE.md#3-правила-імпортів)); engines `^22 \|\| ^24 \|\| >=26` ✓ |
| `ts-morph` | перевірити в Stage 2 | архітектурний тест L7 («адаптер реалізує порт») — лише якщо dependency-cruiser недостатньо |

## 7. Дані та інфраструктура

| Що | Версія (Docker Hub, 2026-11-24) | Рішення |
|---|---|---|
| PostgreSQL | 18.7 (доступна також 19.0) | **18.x** до підтвердження сумісності Prisma 7.10 з PostgreSQL 19 і виходу 19.x з виправленнями; 18 має вбудований `uuidv7()` |
| Redis | 8.12 | `appendonly yes`, `noeviction`. **Ліцензія** Redis 8 — RSALv2 / SSPLv1 / AGPLv3 (на вибір): для самостійного хостингу без модифікацій зазвичай прийнятно, але це рішення власника |
| Valkey (альтернатива Redis) | 9.2 | BSD-ліцензія, сумісний протокол; код RIFTROOM працює з обома (лише `REDIS_URL`) |
| Nginx | 1.30.x (stable) | reverse proxy, TLS, CSP |
| Mailpit | 1.34.1 (Docker Hub, 2026-12-03) | SMTP-пастка для dev; `infrastructure/docker/compose.dev.yml` (Stage 5.2); з Stage 6.3 — також у Testcontainers (той самий образ), справжня доставка листів верифікації в CI |
| Docker / Docker Compose | актуальні на хості | dev-інфраструктура з Stage 5 |
| GitHub Actions | — | CI з Stage 1 |
| S3-compatible storage | вендор не обрано | аватари, аудіо `local-audio`, бекапи |
| Sentry | SaaS або self-hosted — рішення власника | помилки й performance |

## 8. npm Workspaces і Turborepo — як використовуємо

Повне обґрунтування — [ADR-0002](decisions/0002-npm-workspaces.md).

```jsonc
// package.json (корінь) — ЦІЛЬОВИЙ стан після Stage 1. Наявний файл фундаменту оновлюється, а не створюється заново
{
  "name": "riftroom",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "packageManager": "npm@12.2.3",
  "engines": { "node": "^26.13.0", "npm": "^12.2.0" },
  "workspaces": ["apps/*", "packages/*", "tests/*"],
  "scripts": {
    "verify": "node scripts/verify-repository.mjs",
    "dev": "turbo run dev",
    "build": "turbo run build",
    "lint": "turbo run lint",
    "typecheck": "turbo run typecheck",
    "test": "turbo run test",
    "test:e2e": "turbo run test:e2e",
    "depcruise": "depcruise apps packages tests --config .dependency-cruiser.cjs",
    "check:arch": "npm run depcruise && node scripts/check-prisma-boundaries.mjs && node scripts/check-singletons.mjs && node scripts/check-workspace-deps.mjs"
  },
  "allowScripts": { /* явний перелік пакетів з дозволеними install-скриптами (npm 12) */ },
  "overrides": { /* порожньо на старті */ }
}
```

| Задача | Команда |
|---|---|
| Встановлення в CI | `npm ci` |
| Усі перевірки | `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run check:arch` |
| Скрипт одного workspace | `npm run dev --workspace @riftroom/web` |
| Додати залежність у workspace | `npm install zod@4.6.7 --workspace @riftroom/contracts` |
| Додати dev-залежність | `npm install -D vitest@5.1.1 --workspace @riftroom/web` |
| Лише змінене в CI | `npx turbo run lint typecheck test build --affected` (через `npm run` скрипт) |
| Схвалити install-скрипт | `npm install-scripts approve` → коміт зміни `allowScripts` через PR |

Заборонено: `pnpm`, `yarn`, `bun install`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lock*`, синтаксис `workspace:*`, `catalog:`. CI перевіряє відсутність цих файлів.

## 9. Install-скрипти (npm 12 `allowScripts`)

За документацією npm 12 **блокує lifecycle-скрипти залежностей за замовчуванням**, доки пакет не внесено в `allowScripts` кореневого `package.json`. Практично це ще **не перевірено** в RIFTROOM — зокрема взаємодію з `npm ci --ignore-scripts`, який зараз використовує CI фундаменту. Перевірка — спайк Stage 1 (S6 у [ADR-0002 §4](decisions/0002-npm-workspaces.md#4-спайк-stage-1-задача-14)); запасний варіант — [ADR-0002 §5](decisions/0002-npm-workspaces.md#5-fallback).

Кандидати, які слід розглянути, коли вони з'являться в дереві (рішення фіксується в цій таблиці):

| Пакет | Навіщо скрипт | Рішення (заповнюється в Stage 1+) |
|---|---|---|
| `fsevents` 2.3.3 (опційна залежність Vite, лише macOS) | `node-gyp rebuild` | **заборонено** (`"fsevents": false`): пакет містить готовий `fsevents.node`, на Linux не встановлюється — Stage 1 |
| `prisma` 7.10.1 (`preinstall`), `@prisma/engines` 7.10.1 (`postinstall`) | `prisma`: лише перевірка версії Node (її вже забезпечують `engines` + `engine-strict`); `@prisma/engines`: **мережеве завантаження** бінарника schema-engine з `binaries.prisma.sh` | **обидва заборонено** (`"prisma": false`, `"@prisma/engines": false`) — Stage 5.3a, 2026-12-03. Скрипти не потрібні: `prisma generate` (генератор `prisma-client`, без рушія запитів) працює без них, а CLI сам завантажує schema-engine під час першої команди (`generate` / `migrate`), що перевірено локально й у CI (`database.yml`). **Для production-образу (етап Docker):** завантажити рушій на етапі збірки образу (наприклад, `prisma generate` у build-стадії), щоб `migrate deploy` не ходив у мережу під час rollout |
| `nodemailer` 10.6.3 | — | install-скриптів немає (`prepare` не виконується для пакетів із реєстру; у lockfile немає `hasInstallScript`) — Stage 6.3; `allowScripts` не змінено |
| `argon2` | збірка / завантаження нативного модуля | **не використовується** — Stage 6.2 обрано `@node-rs/argon2` 2.2.2, який install-скриптів не має (ні основний, ні платформні пакети); `allowScripts` не змінено |
| `esbuild` 0.28.2 (транзитивно через Storybook) | `postinstall: node install.js` — перевірка й оптимізація бінарника; **мережеве завантаження**, якщо немає `@esbuild/<platform>` | **заборонено** (`"esbuild": false`): платформний бінарник постачається optionalDependency; Storybook dev / build / tests працюють — UI tooling, 2026-11-25 |
| `msw` | копіювання service worker | Stage 4 |
| `ssh2` 1.17.0 (`install`), `cpu-features` 0.0.10 (`install`) — транзитивно через Testcontainers / docker-modem | `ssh2`: спроба зібрати опційний нативний crypto-binding через node-gyp (невдача ігнорується); `cpu-features`: node-gyp-збірка опційної залежності `ssh2` | **обидва заборонено** (`"ssh2": false`, `"cpu-features": false`) — Stage 5.5, 2026-12-04: `ssh2` працює на чистому JS, а SSH-доступ до Docker-хоста нам не потрібен (лише локальний сокет) |
| `protobufjs` 7.6.6 (`postinstall`) — транзитивно через `dockerode` | лише друкує попередження, якщо залежний пакет вказав версію не за схемою `protobufjs` | **заборонено** (`"protobufjs": false`) — Stage 5.5, 2026-12-04: нічого не встановлює й не змінює |

## 10. Overrides

Записи нижче. Правила додавання — [PROJECT_STRUCTURE.md §5](PROJECT_STRUCTURE.md#5-правила-workspace-пакетів): лише безпекові виправлення транзитивних залежностей або підтверджені конфлікти peer; кожен запис — рядок у цій таблиці з датою й умовою зняття.

| Пакет | Override | Чому | Додано | Зняти, коли |
|---|---|---|---|---|
| `@joshwooding/vite-plugin-react-docgen-typescript` (через `@storybook/react-vite` 10.6.8, який пінить `^0.7.0`) | `0.9.1` | **безпека (dev):** 0.7.0 тягне `glob` 13 / `minimatch` 10 — GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249 (moderate). 0.9.1 перейшов на `tinyglobby`. Плагін активний лише за `reactDocgen: 'react-docgen-typescript'`; у нас типовий `react-docgen` | 2026-11-25 | `@storybook/react-vite` залежатиме від плагіна ≥ 0.9 (перевіряти при кожному оновленні Storybook / PR Dependabot) |
| `effect` (через `@prisma/config` 7.10.1, який пінить `3.20.0`; транзитивно `prisma` CLI) | `3.22.6` | **безпека:** `effect` ≤ 3.22.0 — GHSA-7589-6fvf-x4pw (high, ReDoS у `Schema.TemplateLiteral`), виправлено в 3.22.1. Мінорне оновлення в межах 3.x; `npm audit` (повний і `--omit=dev`) — 0 вразливостей; `generate` / `migrate` перевірено в CI. Override глобальний: вкладена форма `{ "@prisma/config": { "effect": … } }` з `install-strategy=linked` у npm 12.2.3 не застосовується. `effect` у дереві лише через Prisma | 2026-12-03 | `@prisma/config` залежатиме від `effect` ≥ 3.22.1 (перевіряти при кожному оновленні Prisma) |
| `glob` (через `archiver-utils` 5.0.2 → `archiver` 7.0.1 → `testcontainers` 12.2.2, який вимагає `^10`) | `14.0.7` | **безпека (dev):** `glob` 10.5.0 / `minimatch` 9 — GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 (moderate; ті самі, що в рядку Storybook). Виправлено в `glob` ≥ 13.0.7, але 13.x тягне `minimatch` 10 (ще вразливий за GHSA-c859), тому 14.0.7 (`minimatch` ^11.0.5 → 11.0.9). `archiver-utils` викликає лише `glob.sync` (є в 14, CJS-експорт є); Testcontainers його не використовує на нашому шляху (копіювання файлів у контейнер). `npm audit` (повний і `--omit=dev`) — 0. **Увага (npm 12.2.3, linked):** якщо додати override до наявного lock-файла вручну видаленими записами, npm може взагалі пропустити пакет — lock перегенеровано встановленням із override, перевірено `npm ci` і `npm ls --all` | 2026-12-04 | `archiver-utils` (або `testcontainers`) залежатиме від `glob` ≥ 13.0.7 з `minimatch` ≥ 11.0.8 (перевіряти при кожному оновленні Testcontainers) |
| `mysql2` (через `prisma` CLI 7.10.1, який пінить `3.24.4`) | `3.25.0` | **безпека:** `mysql2` ≤ 3.24.6 — GHSA-f763-mv90-7rv9 (high, SQL-ін’єкція в режимі `NO_BACKSLASH_ESCAPES`). 3.25.0 — перша виправлена версія, мінорне оновлення в межах 3.x. Застосунок MySQL не використовує: пакет є лише в дереві CLI. Після override `npm audit --omit=dev --audit-level=high` і повний `npm audit --audit-level=high` — exit 0. Lock оновлено командою `npm update mysql2` (звичайний `npm install` override не підхоплює), перевірено `npm ci` з нуля, `prisma validate` і `generate` | 2026-12-25 | `prisma` залежатиме від `mysql2` ≥ 3.25.0 (перевіряти при кожному оновленні Prisma) |
| `ws` (через `engine.io-client` 6.6.8 → `socket.io-client` 4.8.4, який вимагає `~8.21.0`) | `8.23.0` | **безпека:** `ws` 8.21.x — GHSA-37g9-w4hg-h9qr (high). 8.23.0 — мінорне оновлення в межах 8.x; сервер `engine.io` уже на `~8.23`. Після override у дереві одна копія `ws` 8.23.0; `npm audit --audit-level=high` — 0 (лише 2 давні low у `@nestjs/cli`), `--omit=dev` — 0. Реальні інтеграційні й браузерні тести Stage 7 проходять з ним. Lock перегенеровано встановленням із override (та сама особливість npm 12.2.3 linked, що в рядку `glob`), перевірено `npm ci` з нуля | 2026-12-11 | `engine.io-client` залежатиме від `ws` ≥ 8.23 (перевіряти при кожному оновленні Socket.IO / PR Dependabot) |
| `stats-gl` (через `@react-three/drei`) | ~~`{ \"three\": \"^0.187.0\" }`~~ — **видалено в Stage 4.6** разом із drei | `stats-gl@2.4.2` має жорстку залежність `three ^0.170.0` → друга копія Three.js у дереві (підтверджений конфлікт) | 2026-11-25 | drei перейде на `stats-gl` з `three` лише як peer, або drei прибрано з `ui` |

## 11. Сумісність: зведення

| Пара | Статус |
|---|---|
| Node 26 ↔ npm 12, Vite 8, Vitest 5, React Router 8.5, Testcontainers 12, dependency-cruiser 18, Prisma 7.10 | ✓ за `engines` |
| Vite 8 ↔ `@vitejs/plugin-react` 6.3, Vitest 5.1, Storybook 10.6 | ✓ за `peerDependencies` |
| React 19.3 ↔ React Router 8.5, TanStack Query 5, Zustand 5.1, Storybook 10.6 | ✓ |
| NestJS 12.6 ↔ `@nestjs/bullmq` 12.0, `@nestjs/throttler` 6.8, `nestjs-cls` 7 / transactional 4, `@sentry/nestjs` 11 | ✓ |
| Prisma 7.10.1 ↔ `@nestjs-cls/transactional-adapter-prisma` 2.0.2 | ✅ перевірено (Stage 5.3c): interactive `$transaction` згенерованого клієнта `prisma-client` з `@prisma/adapter-pg` на PostgreSQL 18 у CI; адаптер імпортує `@prisma/client` лише як тип |
| TypeScript 6.0.3 ↔ Nest CLI 12 (`~6.0.2`), Prisma (`>=5.4`), Storybook (`>=4.9`) | ✓ |
| Turborepo 2.11.13 ↔ npm 12 lockfile / `install-strategy=linked` / `turbo prune` | ✅ перевірено практично (S1, S2, S8 у [STAGE_1_SPIKE.md](implementation/STAGE_1_SPIKE.md)) |
| npm 12 `allowScripts` ↔ `npm ci` у CI | ✅ перевірено (S6): строгий режим зупиняє встановлення на неперевіреному скрипті |
| npm 12 `allowScripts` / linked ↔ `esbuild`, Storybook 10.6, Vitest browser + `playwright` 1.65, Three.js / R3F / drei | ✅ перевірено (UI tooling): `esbuild` — deny; Storybook потребує `getAbsolutePath`; R3F JSX-типи і `tunnel-rat` потребують обходів ([UI_TOOLING.md §7](implementation/UI_TOOLING.md#7-npm-12-install-strategylinked-результати-сумісності)) |
| npm 12 `allowScripts` / linked ↔ Prisma 7.10.1 | ✅ перевірено (Stage 5.3a): `npm ci` зі строгою політикою, обидва install-скрипти заборонені; `prisma generate` у linked-дереві, `migrate deploy` і PrismaClient + adapter-pg на PostgreSQL 18 у CI |
| npm 12 `allowScripts` / linked ↔ `@node-rs/argon2` 2.2.2 | ✅ перевірено (Stage 6.2): install-скриптів немає, `npm ci` зі строгою політикою, платформні пакети в lockfile; hash / verify на macOS arm64 і Linux x64 glibc (CI). **musl не перевірено** |
| npm 12 `allowScripts` / linked ↔ `nodemailer` 10.6.3 | ✅ перевірено (Stage 6.3): без залежностей і install-скриптів, `npm ci` зі строгою політикою; SMTP-доставка до Mailpit на Linux x64 (CI, Testcontainers) |
| npm 12 `allowScripts` / linked ↔ `msw` | **не перевірено** — пакет ще не встановлений; перевірка при додаванні |
| npm 12 `allowScripts` / linked ↔ `@playwright/test` (e2e) | ✓ Stage 4 PR C: install-скриптів немає, `npm ci` зі строгою політикою проходить |
| shadcn CLI 4.23 ↔ Tailwind 4.3, monorepo-розміщення в `packages/ui` | ✅ перевірено; CLI генерує імпорти `cn` / `radix-ui`, що нормалізуються ([UI_TOOLING.md §4](implementation/UI_TOOLING.md#4-shadcnui)) |
| React 19.3 ↔ `@react-three/fiber` 9.8.2 (`>=19 <19.4`), drei 10.7.9 | неактуально з Stage 4.6 (R3F видалено); оновлення React до 19.4 більше не блокується; один екземпляр React і Three.js у дереві; WebGL2 рендеринг перевірено в Chrome |
| Prisma 7.10 ↔ PostgreSQL 19 | **не перевірено** → використовуємо 18.x |
| View Transitions API ↔ React 19.3 і цільові браузери | **перевірити** в Stage 4 |

## 12. Альтернативи й причини вибору

| Область | Обрано | Альтернативи | Чому |
|---|---|---|---|
| Менеджер пакетів | npm 12 | pnpm, Yarn, Bun | рішення власника; за документацією npm 12 має default-deny install-скриптів і стабільну linked-стратегію, але їхня практична придатність для RIFTROOM перевіряється в спайку Stage 1 (ADR-0002) |
| Оркестрація monorepo | Turborepo | Nx, лише npm `--workspaces` | Turborepo — граф задач і кеш без генераторів і vendor lock-in; голі npm-скрипти не мають кешу й `--affected` |
| Збирач frontend | Vite | Next.js, Rsbuild | SPA без SSR; Vite — стандарт для React + Storybook |
| Маршрутизація | React Router 8 (data mode) | TanStack Router | зрілий, data mode покриває lazy-маршрути; TanStack Router — сильна альтернатива з типізацією маршрутів, можна переглянути на Stage 4 |
| Серверний стан | TanStack Query | SWR, RTK Query | кеш, інвалідація, оптимістичні оновлення, керований кеш для realtime |
| Клієнтський стан | Zustand (vanilla) | Jotai, Redux Toolkit, власний observable | vanilla-сховища без React, малий API |
| UI | shadcn/ui + Radix + Tailwind 4 | MUI, Mantine, Chakra | контроль над кодом і візуальною мовою |
| Backend | NestJS 12 (Express) | Fastify-адаптер Nest, Hono, Fastify | модулі й DI Nest відповідають модульному моноліту; Express-адаптер — найбільша сумісність middleware. Fastify-адаптер можна оцінити пізніше |
| ORM | Prisma 7 | Drizzle, Kysely, TypeORM | зрілі міграції, multi-file schema, multiSchema, адаптер транзакцій `nestjs-cls` |
| Realtime | Socket.IO 4.8 | `ws`, uWebSockets.js, SSE | кімнати, ack, Redis-adapter, reconnect «з коробки» |
| Черги | BullMQ (за реальної потреби) | pg-boss, Redis sorted set + poller | delayed jobs, що переживають рестарт; Redis уже є |
| Лінтинг | oxlint | ESLint | швидкість, менше конфігурації; межі — dependency-cruiser |
| Архітектурні правила | dependency-cruiser | eslint-plugin-boundaries, Nx boundaries, Turborepo boundaries | файлові правила для FE і BE одним інструментом |
| Хешування паролів | Argon2id | bcrypt, scrypt | рекомендація OWASP |
