# Stage 1 — npm 12 / Turborepo compatibility spike

> **Дата:** 2026-11-24 · **Гілка:** `chore/mvp-monorepo-foundation` · **Задача:** ROADMAP 1.4, план S1–S8 з [ADR-0002 §4](../decisions/0002-npm-workspaces.md#4-спайк-stage-1-задача-14).
> Рішення за результатами — [ADR-0005](../decisions/0005-npm-install-strategy.md).

Усі перевірки виконано практично на реальному monorepo цієї гілки (`apps/web`, `apps/api`, `packages/contracts`, `packages/config`), а не на окремому демо-проєкті. Експерименти, що змінюють файли (hoisted, phantom-імпорт, prune), робились в ізольованих копіях репозиторію поза робочим деревом.

**Висновок одним рядком:** `install-strategy=linked` працює з усім стеком Stage 1 і дає ізоляцію, якої немає в hoisted-режимі; `allowScripts` у строгому режимі працює як очікувалось; Turborepo коректно читає npm 12 lockfile, кешує, визначає `--affected` і робить `prune`. Це **не означає** еквівалентності з pnpm — див. «Обмеження висновків».

## Середовище

| | Локально (спайк) | GitHub Actions |
|---|---|---|
| Node.js | 26.13.1 (офіційний архів nodejs.org, SHA-256 перевірено, ізольовано від системного Node 22.18) | 26.13.1 з `.nvmrc` через `actions/setup-node` |
| npm | 12.2.3 (у межах ізольованої інсталяції) | 12.2.3 (`npm install --global npm@12.2.3` після setup-node; Node 26 постачається з npm 11.20.0) |
| ОС | macOS arm64 | ubuntu-24.04 |
| Turborepo | 2.11.13 | 2.11.13 |
| Docker | 29.1.3 (лише для S8) | — |

## Результати

| # | Конфігурація | Команда | Фактичний результат | Висновок |
|---|---|---|---|---|
| S1a | `install-strategy=linked` | `npm install --install-strategy=linked` | exit 0, 306 пакетів за 12 с, 0 вразливостей. Корінь `node_modules` містить лише `.store` і залежності кореня; кожен workspace має власний `node_modules` із symlink-ами. `@riftroom/*` у lockfile — `link: true` на шляхи workspace-ів | працює |
| S1b | linked, повторне встановлення | `npm ci --install-strategy=linked --strict-allow-scripts` | exit 0 за 5,3 с | відтворюване встановлення з lockfile |
| S1c | `install-strategy=hoisted` (окрема копія) | `npm ci --install-strategy=hoisted --strict-allow-scripts` | exit 0 за 2,9 с; 260 пакетів у кореневому `node_modules`; `package-lock.json` **ідентичний** linked-варіанту | стратегія не впливає на lockfile — перемикання не потребує змін lockfile |
| S2a | linked | `npm run build` (холодний) | 3 задачі, 0 з кешу, 2,8 с; `contracts` збирається перед `api` і `web` (`^build`) | граф залежностей правильний |
| S2b | linked | `npm run build` (повторно) | `3 cached, 3 total`, 43 мс, `FULL TURBO` | кеш працює |
| S2c | hoisted-копія з git | `TURBO_SCM_BASE=HEAD turbo run build test --affected --dry=json` | без змін → `[]`; зміна `apps/web/src/styles.css` → web (+ збірка його залежностей); зміна `packages/contracts` → api і web; зміна `apps/api` → без web | `--affected` коректно читає npm 12 lockfile і граф |
| S3 | linked | `npm run typecheck`, `lint`, `test`, `check:arch`; `npm run dev` | усі exit 0; `dev` піднімає Vite (5173) і Nest (3000); `GET /api/health` → 200 напряму й через проксі Vite; у консолі браузера немає помилок | Vite 8, Vitest 5, Nest CLI 12, oxlint, dependency-cruiser працюють із linked |
| S3b | linked, Vitest + Nest DI | тимчасовий тест: провайдер із залежністю в конструкторі, `oxc.decorator.emitDecoratorMetadata: true` / `false` | `true` → проходить; `false` → падає | DI NestJS під Vitest працює через вбудований oxc, **SWC не потрібен**; опція в `apps/api/vitest.config.ts` обов'язкова (тест не закомічено) |
| S5a | linked + phantom-імпорт `rxjs` у web (пакет оголошено лише в api) | `tsc`, `vite build`, `depcruise` | tsc: `TS2307 Cannot find module 'rxjs'`; Vite: `failed to resolve import "rxjs"`; depcruise: `not-to-unresolvable` | linked-стратегія фізично не дає імпортувати неоголошений пакет |
| S5b | hoisted + той самий phantom-імпорт | ті самі | tsc і Vite **успішні** (пакет знайдено в кореневому `node_modules`); depcruise спершу **не** знайшов порушення | у hoisted-режимі фізичної ізоляції немає |
| S5c | hoisted, виправлена конфігурація depcruise | `depcruise apps packages` | `no-non-package-json: apps/web/src/app/phantom-probe.ts → node_modules/rxjs/dist/types/index.d.ts` | **знайдено й виправлено помилку конфігурації:** шаблон `exclude: (^\|/)dist/` відкидав залежності, що резолвляться в `node_modules/<pkg>/dist/`, і правила для npm-пакетів були частково сліпими. Тепер виключаються лише `^(apps\|packages)/<ws>/(dist\|coverage\|.turbo)/`; регресійний тест — `scripts/tests/architecture-rules.test.mjs` |
| S6a | без запису в `allowScripts` | `npm ci` | exit 0; `npm warn install-scripts … fsevents@2.3.3 (install: node-gyp rebuild)` — скрипт заблоковано | default-deny працює |
| S6b | без запису, строгий режим | `npm ci --strict-allow-scripts` (і `strict-allow-scripts=true` у `.npmrc`) | exit 1, `ESTRICTALLOWSCRIPTS: fsevents@2.3.3` | новий пакет зі скриптом зупиняє встановлення, доки рішення не зафіксоване |
| S6c | `"allowScripts": { "fsevents": false }` (через `npm install-scripts deny fsevents`) | `npm ci` зі строгим `.npmrc` | exit 0, без попереджень | рішення зафіксоване в `package.json` і проходить review |
| S6d | `--ignore-scripts` | `npm ci --ignore-scripts` | exit 0, **жодного** попередження про неперевірені скрипти | `--ignore-scripts` ховає сигнал політики; CI переведено на `npm ci` зі строгим `.npmrc` |
| S7 | фікстура lockfile, де `@riftroom/contracts` резолвиться з registry | `node --test scripts/tests/workspace-deps.test.mjs` | тест виявляє `must link to the local workspace` | захист від dependency confusion (G10) перевіряється автоматично; реальний lockfile — `link: true` для всіх 4 workspace-ів |
| S8a | hoisted-копія з `.npmrc` (linked) | `turbo prune @riftroom/api --docker` | `out/json`, `out/full`, `out/package-lock.json`; 318 записів lockfile замість 369; немає React; Vite лишився (залежність Vitest); `.npmrc` скопійовано | prune працює з npm 12 lockfile |
| S8b | тимчасовий multi-stage Dockerfile (не в репозиторії), `node:26.13.1-bookworm-slim`, npm 12 | `docker build` → `npm ci` → `turbo run build --filter=@riftroom/api` → `npm ci --omit=dev` → `docker run` | образ зібрано за 39 с; `GET /api/health` → `200 {"status":"ok","service":"riftroom-api"}`; у production `node_modules` немає vitest / vite / typescript / Nest CLI | шлях «prune → Docker» для Stage 14 підтверджено |

### `fsevents`

`fsevents@2.3.3` — опційна залежність Vite лише для macOS. Пакет постачається з готовим `fsevents.node`, тому його `install`-скрипт (`node-gyp rebuild`) не потрібен. Рішення: **заборонити** (`"fsevents": false`). На Linux (CI, Docker) пакет не встановлюється.

## Обране рішення

| Налаштування | Значення | Чому |
|---|---|---|
| `install-strategy` | **`linked`** (`.npmrc`) | S1, S3, S5a: працює з усім стеком Stage 1 і фізично блокує phantom-імпорти |
| `strict-allow-scripts` | `true` (`.npmrc`) | S6b: неперевірений install-скрипт зупиняє встановлення локально й у CI |
| `allowScripts` | `{ "fsevents": false }` | S6c |
| `allow-git`, `allow-remote` | `none` | явно, хоча це вже значення npm 12 за замовчуванням |
| `engine-strict` | `true` | встановлення неможливе на Node / npm, нижчих за `engines` |
| G8 (`no-non-package-json`) | лишається обов'язковим | друга лінія захисту і **основна** лінія у fallback-режимі |

**Fallback**, якщо linked-стратегія виявиться несумісною з інструментом наступних етапів (Prisma, Storybook, Playwright): `install-strategy=hoisted` + обов'язкове правило G8. S1c і S5c показують, що він працює без змін lockfile, але ізоляція тоді лише статична.

## Що не перевірялось (і чому)

| Пункт ADR-0002 §4 | Статус | Коли |
|---|---|---|
| S4 `prisma generate` і шлях згенерованого клієнта під linked | **перевірено в Stage 5.3a**: генератор `prisma-client` пише в `apps/api/src/platform/database/generated/` (gitignored), Turbo запускає `db:generate` перед `build` / `typecheck` / `test` | — |
| S3 Storybook build під linked | **не перевірено** — Storybook не входить у Stage 1 | етап дизайн-системи |
| S3 Playwright під linked | **не перевірено** — e2e не входить у Stage 1 | разом із першим e2e-тестом |
| Install-скрипти Prisma, `argon2`, `esbuild`, `msw` | **не перевірено** — пакети ще не встановлені | при їх додаванні; строгий режим змусить ухвалити рішення |
| Windows | **не перевірено** | за потреби |

## Обмеження висновків

- npm 12 linked-стратегія за поведінкою **схожа** на ізольований `node_modules` pnpm у перевірених сценаріях, але ми **не стверджуємо еквівалентності** гарантій безпеки з pnpm: не перевірялися, наприклад, вкладені peer-залежності, `npm link`, глобальні бінарники.
- Висновки чинні для версій із таблиці «Середовище». Оновлення npm або Turborepo — привід повторити S1, S2, S5, S6, S8.
