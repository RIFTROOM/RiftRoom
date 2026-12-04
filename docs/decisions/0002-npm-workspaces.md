# ADR-0002: Monorepo на npm Workspaces + Turborepo

- **Статус:** Запропоновано (Stage 0, очікує затвердження власником)
- **Дата:** 2026-11-24
- **Пов'язані:** [TECH_STACK.md](../TECH_STACK.md), [PROJECT_STRUCTURE.md §5](../PROJECT_STRUCTURE.md#5-правила-workspace-пакетів), [LEGACY_REVIEW.md](../LEGACY_REVIEW.md)

## Контекст

RIFTROOM складається з `apps/web`, `apps/api`, `apps/storybook`, `tests/e2e` і спільних пакетів `contracts`, `ui`, `config`. Потрібні:

- атомарні зміни контрактів одразу на frontend і backend (один PR);
- однакові версії спільних залежностей (React, TypeScript, Zod, Vitest);
- відтворювана збірка й швидкий CI, що перевіряє лише змінене.

Попередня версія використовувала pnpm 12 (strict `node_modules`, catalog, `allowBuilds`). Для нового проєкту власник ухвалив принципове рішення: **лише npm**. Цей ADR фіксує, які механізми npm використовуємо замість інструментів pnpm, що з цього підтверджено, а що треба перевірити.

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

### 3. Можливості npm 12: що підтверджено, а що ні

**Ми не стверджуємо, що npm 12 дає гарантії, еквівалентні попередній конфігурації pnpm.** Нижче окремо позначено, що підтверджено офіційною документацією npm, а що ще не перевірено на практиці в RIFTROOM. Висновки про безпеку й ізоляцію залежностей робляться лише після спайку Stage 1.

Позначення: 📄 — описано в офіційних джерелах npm (npm/cli CHANGELOG v12.x і документація; прочитано 2026-11-24, не перевірено руками) · ✅ — перевірено практично в цьому репозиторії · ❓ — не перевірено, перевіряється в спайку.

| Механізм | Що відомо | Статус | Що лишається перевірити |
|---|---|---|---|
| **Workspaces і лінкування** `"@riftroom/x": "*"` | підтримуються npm з v7; workspace-пакет лінкується замість завантаження з registry, якщо версія задовольняє діапазон | 📄; ✅ лише `npm ci` фундаменту без пакетів (`workspaces: apps/*, packages/*`) | лінкування реальних пакетів, резолвінг `exports` і умови `@riftroom/source` у Vite / Vitest / Nest; поведінка, якщо workspace відсутній (резолв у registry — ризик dependency confusion) |
| **`allowScripts`** (default-deny lifecycle-скриптів залежностей) | у npm 12.0.0 позначено як breaking change; схвалення — `npm install-scripts approve`, запуск схвалених — `npm rebuild` | 📄 | взаємодія з `npm ci` у CI (фундамент зараз запускає `npm ci --ignore-scripts`); поведінка для Prisma, `argon2`, `esbuild`, `msw`; відтворюваність на чистій машині |
| **`allow-git` / `allow-remote`** = `none` за замовчуванням | breaking change npm 12.0.0 | 📄 | що жодна наша залежність не вимагає git / tarball-джерел |
| **`install-strategy=linked`** (ізольовані `node_modules`) | у npm 12 стратегію переведено з experimental у stable (npm/cli#9674); npm рекомендує її для виявлення phantom-залежностей | 📄 | сумісність із Turborepo (хешування, `--affected`, `prune`), Vite, Vitest, Nest CLI, `prisma generate` (шлях згенерованого клієнта), Storybook, Playwright, TypeScript-резолвінгом і Docker-образом; чи справді import неоголошеного пакета падає |
| **Dependency isolation загалом** | без linked-стратегії npm за замовчуванням hoist-ить залежності — phantom-імпорти технічно можливі | 📄 | чи достатньо dependency-cruiser `no-non-package-json` (G8) як компенсації в hoisted-режимі |
| **`turbo prune --docker` з npm 12 lockfile** | Turborepo підтримує npm; підтвердження для lockfile npm 12 і linked-стратегії не знайдено | ❓ | чи генерує prune коректний підмножинний lockfile, і чи `npm ci --omit=dev` у Docker дає робочий образ API |
| **Turborepo і `package-lock.json` npm 12** | регресії Turborepo, що стосувались іншого менеджера пакетів, закрито (див. TECH_STACK) | ❓ | парсинг lockfile, коректність кешу й `--affected` |
| **Версії спільних залежностей** (замість catalog) | у npm немає catalog | — | `scripts/check-workspace-deps` + групування Dependabot |
| **Відтворювана збірка** | `npm ci` падає, якщо lockfile не відповідає `package.json` | 📄; ✅ у CI фундаменту | — |
| **Dependency confusion для `@riftroom/*`** | `"*"` може резолвитися в registry, якщо workspace відсутній | 📄 (загальна поведінка npm) | `check-workspace-deps` перевіряє в lockfile `link: true` (G10); реєстрація npm-організації `@riftroom` (S-7) |
| **Peer-конфлікти** | `overrides` у корені; `--legacy-peer-deps` заборонено | 📄 | — |

### 4. Спайк Stage 1 (задача 1.4)

**Мета:** практично підтвердити або спростувати рядки ❓ / 📄 таблиці вище і обрати стратегію встановлення. Результат — ADR-0005 з таблицею фактичних результатів (команди, версії, вивід).

Середовище: Node і npm з рішення A-9, чиста машина і GitHub Actions. Мінімальні workspace-и: Vite + React, Vitest, Nest (build + start), пакет зі збіркою (`contracts`-подібний), `prisma generate`, Storybook build, Playwright smoke.

| # | Перевірка | Критерій успіху |
|---|---|---|
| S1 | `npm ci` з `install-strategy=linked` і hoisted | обидва варіанти встановлюються; час і розмір фіксуються |
| S2 | `turbo run build lint typecheck test` і `--affected` у PR | правильні задачі, коректний кеш, повторний запуск — cache hit |
| S3 | Vite dev / build, Vitest, Nest build / start, Storybook build, Playwright | усе працює в обраній стратегії |
| S4 | `prisma generate` і шлях клієнта | Nest-застосунок імпортує згенерований клієнт |
| S5 | Фікстура phantom-імпорту | linked: падає під час збірки; hoisted: ловить dependency-cruiser G8 |
| S6 | `allowScripts`: пакет зі скриптом без дозволу, потім `npm install-scripts approve` | несхвалений скрипт не виконується; схвалений — виконується в `npm ci` на CI; задокументовано взаємодію з `--ignore-scripts` |
| S7 | Фікстура dependency confusion (видалений workspace) | `check-workspace-deps` ламає CI |
| S8 | `turbo prune @riftroom/api --docker` → `npm ci --omit=dev` → запуск API в контейнері | образ стартує й відповідає на health |

### 5. Fallback

| Якщо не працює | Запасний варіант |
|---|---|
| `install-strategy=linked` несумісна з будь-яким критичним інструментом | **hoisted** (стратегія npm за замовчуванням) + **обов'язкове** правило G8 (dependency-cruiser `no-non-package-json`) + `check-workspace-deps`. Повернення до linked — окремим ADR, коли сумісність підтвердиться |
| `allowScripts` дає невідтворювану поведінку в CI | `npm ci --ignore-scripts` (як у фундаменті) + явні кроки для потрібних пакетів (`prisma generate` як Turborepo-задача, `npm rebuild <pkg>` для схвалених нативних модулів); перелік — у TECH_STACK §9 |
| `turbo prune` некоректно обробляє lockfile | Docker-образ збирається з повної копії репозиторію з `npm ci --omit=dev --workspace @riftroom/api` (перевірити, що npm 12 коректно обмежує встановлення workspace-ом) або з multi-stage копіюванням зібраного `dist` і production-залежностей |
| npm 12 непридатний загалом | npm 11 (постачається з Node 26) + `--ignore-scripts` + G8. Рішення власника; заборона pnpm / Yarn / Bun лишається |

### 6. Внутрішні пакети й збірка

- `@riftroom/contracts` виконується в Node (API) → збирається `tsc -b` у `dist/` (ESM + `.d.ts`); власна умова `exports` `@riftroom/source` віддає `src/` Vite, Vitest і frontend-typecheck. Turborepo: `build` API залежить від `^build`.
- `@riftroom/ui` споживають лише Vite-застосунки (web, Storybook) → без збірки, `exports` на `src/`.
- `@riftroom/config` — конфіги без збірки.

### 7. Фіксація версій

- Точні версії (без `^`) для інструментів збірки й тих, де `latest` небезпечний (`prisma` — dist-tag `latest` вказує на 8.0 RC). Для бібліотек — `^` у межах мажора, відтворюваність дає lockfile.
- Dependabot (npm + GitHub Actions) з групуванням оновлень за екосистемами (React, Nest, Storybook, тести).
- Перед Stage 1 перевірка версій з [TECH_STACK.md](../TECH_STACK.md) повторюється.

### 8. CI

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
- Документовані механізми npm 12 (default-deny install-скриптів, заборона git / remote-залежностей, `npm ci`) **потенційно** закривають основні ризики ланцюжка постачання. Чи досягає це рівня попередньої конфігурації pnpm — відкрите питання до результатів спайку; до того ми цього не стверджуємо.
- Turborepo працює однаково з будь-яким менеджером пакетів.

**Негативні / ризики**
- Немає catalog → дисципліна версій тримається на скрипті й Dependabot.
- `install-strategy=linked` у npm новіша за ізольовану модель pnpm; можливі несумісності з інструментами (саме тому — спайк і fallback на hoisted + G8).
- У hoisted-режимі ізоляцію залежностей забезпечує лише статична перевірка (G8), а не файлова система.
- npm 12 не входить у Node 26 за замовчуванням (там npm 11) — потрібен крок встановлення в dev і CI.
- Сумісність `turbo prune` з npm 12 lockfile треба підтвердити.

## Розглянуті альтернативи

| Альтернатива | Чому ні |
|---|---|
| pnpm (як у попередній версії) | рішення власника: лише npm |
| Yarn (Berry / PnP) | рішення власника; PnP додає несумісності з інструментами |
| Bun як package manager | рішення власника; менш передбачувана сумісність для NestJS/Prisma |
| npm 11 (входить у Node 26) | за документацією немає default-deny install-скриптів і стабільної linked-стратегії; лишається запасним варіантом (розділ 5) |
| Nx замість Turborepo | потужніший, але важчий (генератори, плагіни), більше vendor lock-in; Turborepo достатньо |
| Без оркестратора (лише `npm run --workspaces`) | немає кешу, графа `^build` і `--affected` |
