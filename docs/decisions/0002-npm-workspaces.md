# ADR-0002: Monorepo на npm Workspaces + Turborepo

- **Статус:** Запропоновано (Stage 0, очікує затвердження власником)
- **Дата:** 2026-11-24
- **Пов'язані:** [TECH_STACK.md](../TECH_STACK.md), [PROJECT_STRUCTURE.md §5](../PROJECT_STRUCTURE.md#5-правила-workspace-пакетів), [LEGACY_REVIEW.md](../LEGACY_REVIEW.md)

## Контекст

RIFTROOM складається з `apps/web`, `apps/api`, `apps/storybook`, `tests/e2e` і спільних пакетів `contracts`, `ui`, `config`. Потрібні:

- атомарні зміни контрактів одразу на frontend і backend (один PR);
- однакові версії спільних залежностей (React, TypeScript, Zod, Vitest);
- відтворювана збірка й швидкий CI, що перевіряє лише змінене.

Попередня версія використовувала pnpm 12 (strict `node_modules`, catalog, `allowBuilds`). Для нового проєкту власник ухвалив принципове рішення: **лише npm**. Цей ADR фіксує, як отримати від npm ті самі гарантії.

## Рішення

### 1. Інструменти

- **npm Workspaces** — один кореневий `package.json` з полем `workspaces: ["apps/*", "packages/*", "tests/*"]`, **один** `package-lock.json`. Обидва файли вже існують у фундаменті репозиторію (commit `dea055a`, поки без залежностей); Stage 1 **оновлює** їх, а не створює заново ([TECH_STACK.md](../TECH_STACK.md#поточний-фундамент-репозиторію-і-розбіжності)).
- **npm 12.2.x** (`packageManager: "npm@12.2.3"`, `engines.npm`), Node.js **26 LTS** (`.nvmrc`, `engines.node`, `engine-strict=true`). Версії — [TECH_STACK.md](../TECH_STACK.md#1-runtime-і-менеджер-пакетів).
- **Turborepo 2.11.x** — граф задач (`build` залежить від `^build`), кеш (`build`, `typecheck`, `lint`, `test`), `--affected` у CI.

### 2. Організація monorepo

- Workspace-и: `@riftroom/web`, `@riftroom/api`, `@riftroom/storybook`, `@riftroom/e2e`, `@riftroom/contracts`, `@riftroom/ui`, `@riftroom/config`. Усі `private: true`, `version: 0.0.0`.
- Внутрішні залежності — `"@riftroom/<name>": "*"`. npm лінкує workspace. Синтаксис `workspace:*` не використовується.
- Скрипти: корінь делегує Turborepo (`npm run build` → `turbo run build`); окремий workspace — `npm run <script> --workspace <name>`.
- Залежності додаються командами npm з кореня: `npm install <pkg>@<version> --workspace <name>`.

### 3. Як уникати проблем залежностей без pnpm

| Проблема | Як вирішувала pnpm | Як вирішуємо з npm |
|---|---|---|
| **Phantom dependencies** (імпорт пакета, не оголошеного в `package.json`) | strict `node_modules` | (1) **`install-strategy=linked`** — у npm 12 стратегія стала стабільною (npm/cli#9674) і дає ізольовані `node_modules`, близькі до pnpm; вмикається в `.npmrc`, **якщо спайк Stage 1 підтвердить сумісність з Turborepo, Vite, Nest CLI, Prisma і Storybook**. (2) Незалежно від стратегії — правило dependency-cruiser `no-non-package-json` (G8) ламає CI |
| **Розбіжні версії спільної залежності** | `catalog:` | правило: одна версія кожної спільної залежності в усіх workspace-ах; `scripts/check-workspace-deps` порівнює діапазони в усіх `package.json` і ламає CI. Оновлення — одним PR для всіх workspace-ів (Dependabot з групуванням) |
| **Install-скрипти залежностей** (ланцюжок постачання) | `allowBuilds` + `strictDepBuilds` | **npm 12 блокує lifecycle-скрипти залежностей за замовчуванням**; дозволені пакети перелічуються в `allowScripts` кореневого `package.json` ([TECH_STACK.md §9](../TECH_STACK.md#9-install-скрипти-npm-12-allowscripts)). Кожен дозвіл — через PR з обґрунтуванням |
| **Git- і tarball-залежності** | — | npm 12: `allow-git` і `allow-remote` за замовчуванням `none`; не змінюємо |
| **Dependency confusion** для `@riftroom/*` | `workspace:` протокол гарантує локальне резолвлення | `"*"` може резолвитись у registry, якщо workspace відсутній. Захист: (1) зареєструвати npm-організацію `@riftroom` (рішення власника); (2) `check-workspace-deps` перевіряє в lockfile, що кожен `@riftroom/*` — це `link: true` (G10) |
| **Відтворювана збірка** | `--frozen-lockfile` | `npm ci` у CI (падає, якщо lockfile не відповідає `package.json`); `package-lock.json` комітиться; заборона інших lockfile-ів |
| **Конфлікти peer-залежностей** | `pnpm.overrides`, `peerDependencyRules` | npm `overrides` у корені — лише для безпекових виправлень і підтверджених конфліктів, кожен запис документується з умовою зняття ([TECH_STACK.md §10](../TECH_STACK.md#10-overrides)). `--legacy-peer-deps` **заборонено** |
| **Docker-образ API лише з потрібними залежностями** | `pnpm deploy` | `turbo prune @riftroom/api --docker` → `npm ci --omit=dev` у multi-stage Dockerfile. Перевіряється в спайку Stage 1 (чи коректно `turbo prune` обробляє npm 12 lockfile) |

### 4. Внутрішні пакети й збірка

- `@riftroom/contracts` виконується в Node (API) → збирається `tsc -b` у `dist/` (ESM + `.d.ts`); власна умова `exports` `@riftroom/source` віддає `src/` Vite, Vitest і frontend-typecheck. Turborepo: `build` API залежить від `^build`.
- `@riftroom/ui` споживають лише Vite-застосунки (web, Storybook) → без збірки, `exports` на `src/`.
- `@riftroom/config` — конфіги без збірки.

### 5. Фіксація версій

- Точні версії (без `^`) для інструментів збірки й тих, де `latest` небезпечний (`prisma` — dist-tag `latest` вказує на 8.0 RC). Для бібліотек — `^` у межах мажора, відтворюваність дає lockfile.
- Dependabot (npm + GitHub Actions) з групуванням оновлень за екосистемами (React, Nest, Storybook, тести).
- Перед Stage 1 перевірка версій з [TECH_STACK.md](../TECH_STACK.md) повторюється.

### 6. CI

```
npm ci
npm run lint
npm run typecheck
npm run test
npm run build
npm run check:arch          # dependency-cruiser + prisma boundaries + singletons + workspace deps
(PR) turbo --affected для довгих задач; e2e — за змінами web/api/contracts
```

CI також перевіряє: відсутність `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `yarn.lock`, `bun.lock*`; відсутність `workspace:` і `catalog:` у `package.json`; узгодженість версії Node і npm з `.nvmrc` / `packageManager`.

## Наслідки

**Позитивні**
- Один стандартний менеджер пакетів, що постачається з Node.js (мажор 12 — окремим оновленням), без додаткових інструментів.
- Безпека ланцюжка постачання не гірша за попередню конфігурацію pnpm: default-deny install-скриптів, заборона git/remote-залежностей, `npm ci`.
- Turborepo працює однаково з будь-яким менеджером пакетів.

**Негативні / ризики**
- Немає catalog → дисципліна версій тримається на скрипті й Dependabot.
- `install-strategy=linked` у npm новіша за pnpm; можливі несумісності з інструментами (саме тому — спайк і fallback на hoisted + G8).
- npm 12 не входить у Node 26 за замовчуванням (там npm 11) — потрібен крок встановлення в dev і CI.
- Сумісність `turbo prune` з npm 12 lockfile треба підтвердити.

## Розглянуті альтернативи

| Альтернатива | Чому ні |
|---|---|
| pnpm (як у попередній версії) | рішення власника: лише npm |
| Yarn (Berry / PnP) | рішення власника; PnP додає несумісності з інструментами |
| Bun як package manager | рішення власника; менш передбачувана сумісність для NestJS/Prisma |
| npm 11 (входить у Node 26) | немає default-deny install-скриптів і стабільної linked-стратегії — гірша безпека й контроль phantom-залежностей |
| Nx замість Turborepo | потужніший, але важчий (генератори, плагіни), більше vendor lock-in; Turborepo достатньо |
| Без оркестратора (лише `npm run --workspaces`) | немає кешу, графа `^build` і `--affected` |
