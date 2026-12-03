# UI tooling — встановлення та інтеграція стеку дизайн-системи

> **Дата:** 2026-11-25 · **Гілка:** `chore/mvp-ui-tooling` → `mvp` · **Крок MVP:** 2 (`feat/mvp-design-system`), підготовка інструментів.
> Архітектура UI — [ADR-0003](../decisions/0003-ui-architecture.md). Політика npm — [ADR-0005](../decisions/0005-npm-install-strategy.md). Візуальні правила — [DESIGN.md](../DESIGN.md).

**Що це:** встановлено й перевірено інструменти, на яких будуватиметься дизайн-система: Tailwind CSS 4, shadcn/ui (сім базових примітивів), Radix, lucide, Motion, Storybook 10 з a11y- та Vitest-тестами, стек Three.js для Infinite Rift і self-hosted Inter Variable.

**Чим це не є:** дизайн-система **не завершена**. Фон (D-2), шрифти display/mono (D-3), `Rift`, `WorkspaceFrame` і решта примітивів Stage 3 — попереду. Неон **вирішено** (D-1, 2026-11-25): варіант B «Cyan Ion» — холодний cyan на преміальному темному фоні; токени вже на ньому, точні відтінки й градієнт розлому доводяться до реалізації справжнього Infinite Rift.

## 1. Середовище перевірки

| Що | Значення |
|---|---|
| Node.js / npm | 26.13.1 / 12.2.3 (офіційний архів nodejs.org, SHA-256 перевірено; ізольовано від системного Node 22.18) |
| ОС / GPU | macOS (Darwin 25.6), arm64, Apple M1 Pro |
| Браузер для story-тестів | Google Chrome (системний, `channel: 'chrome'`), headless |
| `.npmrc` | без змін: `install-strategy=linked`, `strict-allow-scripts=true`, `engine-strict`, `allow-git=none`, `allow-remote=none` |

## 2. Розподіл пакетів між workspace-ами

| Workspace | `dependencies` | `peerDependencies` | `devDependencies` (крім уже наявних TS / oxlint / Vitest) |
|---|---|---|---|
| `packages/ui` | `@radix-ui/react-slot` 1.5.0, `@radix-ui/react-avatar` 1.3.1, `@radix-ui/react-separator` 1.2.0, `@radix-ui/react-tooltip` 1.4.1, `class-variance-authority` 0.7.1, `clsx` 2.1.1, `tailwind-merge` 3.7.1, `lucide-react` 1.79.0, `motion` 14.14.0, `tw-animate-css` 1.4.0, `@fontsource-variable/inter` 5.3.0 | `react`, `react-dom` ^19.3.1; `tailwindcss` 4.3.5; **опційні** `three` ^0.187.0, `@react-three/fiber` ^9.8.2, `@react-three/drei` ^10.7.9 (лише для `@riftroom/ui/rift-3d`) | ті самі peers (для тестів і typecheck), `@types/three`, `@types/node`, `jsdom`, Testing Library |
| `apps/web` | `@riftroom/ui` (`*`) | — | `@tailwindcss/vite` 4.3.5, `tailwindcss` 4.3.5 |
| `apps/storybook` | `@riftroom/ui` (`*`), `react`, `react-dom`, `three`, `@react-three/fiber`, `@react-three/drei` | — | `storybook`, `@storybook/react-vite`, `@storybook/addon-a11y`, `@storybook/addon-vitest` 10.6.8; `@vitest/browser`, `@vitest/browser-playwright` 5.1.1; `playwright` 1.65.1; `@tailwindcss/vite`, `tailwindcss` 4.3.5; `vite` 8.3.8; `@vitejs/plugin-react` 6.3.0 |
| корінь | нічого нового | — | — (лише `allowScripts`, `overrides`, скрипти) |

Принципи:
- **Один екземпляр** React, Three.js і Tailwind: це peers `@riftroom/ui`, які забезпечує застосунок. Перевірено: у `node_modules/.store` рівно один `react@19.3.1`, `react-dom@19.3.1`, `three@0.187.0`, `@react-three/fiber@9.8.2`, `tailwindcss@4.3.5`.
- `apps/web` **не** має Three.js у залежностях і не імпортує `@riftroom/ui/rift-3d`.
- Внутрішні залежності — `"*"`, G10 перевіряє `link: true` у lockfile.
- `shadcn` — **не залежність**, а CLI, який запускається через `npx shadcn@4.23.0`.

## 3. `packages/ui`

> **D-15 (2026-12-02):** токени — нейтральна графітова палітра (нові `--sidebar`, `--subtle-foreground`; glass видалено); компоненти App Shell і `FeedWidget` — [APP_SHELL.md](APP_SHELL.md).

```
packages/ui/
├─ package.json          exports: ".", "./motion", "./rift-3d", "./styles.css" (без wildcard, G6)
├─ components.json       конфігурація shadcn CLI (style new-york, cssVariables, iconLibrary lucide)
├─ tsconfig.json         paths "@/*" — ЛИШЕ для shadcn CLI; у коді імпорти відносні
├─ vitest.config.ts      jsdom
├─ test/setup.ts         ResizeObserver-заглушка для Radix Popper, cleanup
└─ src/
   ├─ index.ts           публічний API: cn, іконки, примітиви
   ├─ icons.ts           курований набір lucide-react (застосунки беруть іконки з ui)
   ├─ lib/utils.ts       cn() = clsx + tailwind-merge
   ├─ primitives/        shadcn/ui: button, input, card, avatar, badge, separator, tooltip
   ├─ tokens/            tokens.css (примітиви + семантика + shadcn-контракт), theme.css (Tailwind @theme), contrast.ts
   ├─ styles/globals.css єдиний CSS-вхід: tailwindcss, tw-animate-css, Inter, токени, @source, base
   ├─ motion/            токени руху для JS + RiftMotionConfig (MotionConfig reducedMotion="user")
   └─ rift/              ЄДИНЕ місце для three / @react-three/*: detectWebGL, RiftWebGLProbe (smoke test)
```

- **Без збірки** (як вимагає [PROJECT_STRUCTURE.md §5](../PROJECT_STRUCTURE.md#5-правила-workspace-пакетів)): `exports` вказують на `src/`, споживачі — Vite-застосунки. «Збірка» `ui` перевіряється production-збірками `web` і `storybook`.
- **Токени:** два рівні з [DESIGN.md §2.1](../DESIGN.md#21-кольорова-система). Стандартна палітра Tailwind вимкнена (`--color-*: initial`) — `bg-violet-500`, `text-white` тощо не генеруються. Для shadcn додано `--destructive-foreground`, а `text-white` у згенерованих Button/Badge замінено на токен.
- **Тести токенів** (`tokens.test.ts`): WCAG-контраст усіх ключових пар (OKLCH → sRGB → luminance), порядок поверхонь, відповідність кожного кольору теми токену, синхронність CSS- і JS-токенів руху. Тест довів свою корисність: пропозиція DESIGN `border-strong = oklch(0.45 …)` дає < 3:1 до фону (WCAG 1.4.11) — у токенах `oklch(0.52 0.01 250)`. Cyan Ion: `primary` до фону — 13.5:1, до `surface-1` — 12.7:1, `primary-foreground` на `primary` — 13.5:1 (для порівняння, Ultraviolet мав 7.9:1).
- **Шрифт:** `@fontsource-variable/inter` 5.3.0 імпортується в `globals.css`; Vite копіює `woff2` у збірку (`/assets/inter-*-wght-normal-*.woff2`). `unicode-range` розбиває гарнітуру на сабсети: браузер завантажує лише latin і cyrillic (U+0400–045F, U+0490–0491 — Ґґ). Зовнішніх доменів немає (перевірено в production preview).
- **Тема:** лише темна (DESIGN D-10). `dark:`-варіант — класовий (`<html class="dark">`), тож світлу тему можна додати пізніше без змін компонентів.
- **Motion:** окремий вхід `@riftroom/ui/motion`, щоб `motion/react` потрапляв лише туди, де є анімація. FLIP vs View Transitions вирішується в Stage 4 (ADR-0003 §3).

## 4. shadcn/ui

`components.json` лежить у `packages/ui`. Компоненти додаються **з каталогу `packages/ui`**:

```sh
npx shadcn@4.23.0 add <component> --dry-run --diff   # спершу подивитись
npx shadcn@4.23.0 add <component>
```

**Особливості CLI 4.23, виявлені під час встановлення** (обов'язкові кроки після кожного `add`):

| Що робить CLI | Що робимо ми | Чому |
|---|---|---|
| Імпортує `cn` з npm-пакета **`cn`** (новий пакет shadcn) і встановлює його | замінюємо на `import { cn } from "../lib/utils"`, пакет `cn` видаляємо з `package.json` | стек завдання — `clsx` + `tailwind-merge`; зайва залежність |
| Імпортує примітиви з єдиного пакета **`radix-ui`** і встановлює його (~60 пакетів) | замінюємо на `import * as XPrimitive from "@radix-ui/react-x"` (namespace-імпорт зберігає `XPrimitive.Root`) | встановлюємо **лише** примітиви, які реально використовують додані компоненти. Це свідоме відхилення від тексту ADR-0003 §5 («через пакет `radix-ui`»): ізоляція й менша поверхня ланцюжка постачання важливіші, API ідентичний |
| Додає `"use client"` | видаляємо | RSC немає (`"rsc": false`) |
| `text-white` у destructive-варіантах | `text-destructive-foreground` | стандартна палітра вимкнена |
| `dark:bg-destructive/60` | видаляємо | axe у Storybook знайшов контраст 3.11:1 для напівпрозорого фону |

Додатково (Stage 3, PR A): якщо компонент тягне вже змінений файл (наприклад, `field` → `separator`), CLI питає про перезапис і без TTY **мовчки зупиняється**. Робочий шлях: зберегти наш файл, запустити `add <x> --overwrite`, повернути збережений файл. `toast` у реєстрі 4.23 більше немає (замінено на `sonner`, що вставляє `<style>` і порушує CSP) — Toast написано на `@radix-ui/react-toast`.

Захист від повторення: `ui-npm-allowlist` (dependency-cruiser) зламає `check:arch`, якщо в `packages/ui/src` з'явиться імпорт `cn` чи `radix-ui`.

Іменування: примітиви shadcn зберігають kebab-case імена CLI (`button.tsx`), щоб `shadcn add --diff` порівнював їх із реєстром. Власні компоненти бренду — PascalCase ([PROJECT_STRUCTURE.md §6](../PROJECT_STRUCTURE.md#6-іменування-файлів)).

## 5. Storybook (`apps/storybook`)

| Команда | Що робить |
|---|---|
| `npm run storybook` | dev-сервер на http://localhost:6006 |
| `npm run build:storybook` | статична збірка в `apps/storybook/storybook-static/` (також входить у `npm run build`) |
| `npm run test --workspace @riftroom/storybook` | кожна story як тест у реальному Chrome (Vitest browser mode) + axe (також входить у `npm run test`) |

- Framework `@storybook/react-vite` 10.6.8, addons `addon-a11y` і `addon-vitest`. Telemetry вимкнено (`core.disableTelemetry`).
- Імпорти лише через публічні `exports` `@riftroom/ui` і той самий Tailwind-пайплайн, що й у web.
- `parameters.a11y.test = 'error'`: порушення axe **валять** тест, а не лише показуються в панелі.
- Stories: `Primitives/Button` (Primary з перевірками токенів, шрифту, радіуса, кліку, клавіатури; Variants; Disabled), `Primitives/Overview` (усі сім примітивів, українська кирилиця, завантаження шрифту, tooltip), `Rift/WebGL smoke test`.
- `addon-docs` не встановлено (не потрібен на цьому етапі).

### Тестовий режим Storybook і анімації (Stage 3, PR A)

Після play-функції Storybook у тестовому режимі ставить CSS-анімації на паузу (`animation-play-state: paused`), і пауза переходить у наступні stories того самого файлу. Radix Presence чекає `animationend` exit-анімації, тому Dialog / Menu / Toast **не демонтувались** у тестах (а axe бачив `aria-hidden` на решті сторінки). Рішення:
- продукт: за `prefers-reduced-motion: reduce` оверлеї не мають enter / exit keyframes (`animation-name: none`) — це й вимога DESIGN §2.5;
- тести: story-тести запускаються з `reducedMotion: 'reduce'` (`apps/storybook/vitest.config.ts`) — детерміновано й перевіряє reduced-motion шлях;
- звичайний рух перевірено окремо в Chrome без reduced motion: Toast демонтується після exit-анімації.

## 6. Infinite Rift — 3D-стек

- `three` 0.187.0, `@react-three/fiber` 9.8.2 (peer `react >=19 <19.4` ✓ з React 19.3.1), `@react-three/drei` 10.7.9, `@types/three` 0.187.0. Postprocessing-бібліотек **немає**.
- Увесь 3D-код — у `packages/ui/src/rift/`, вхід `@riftroom/ui/rift-3d`. Головний вхід `@riftroom/ui` його не реекспортує (правило `ui-main-entry-not-to-rift`), Three.js поза `rift/` заборонено (`ui-three-only-in-rift`).
- Застосунки підключають його **лише lazy** (`React.lazy(() => import('@riftroom/ui/rift-3d'))`), як у story.
- `RiftWebGLProbe` — **не** фінальний `Rift`: малює тонку лінію розлому (drei `Line`) і площину glow, після кількох кадрів читає центральний піксель із framebuffer (`readPixels`, `preserveDrawingBuffer`) і показує рендерер. Story-тест проходить, лише якщо піксель освітлений (`r+g+b > 150`, `alpha = 255`) — тобто GPU справді намалював сцену, а не лише встановились пакети.
- Без WebGL компонент показує «WebGL недоступний: …» (`data-webgl-status="unsupported"`), і story-тест **падає** — нічого не видається за успіх.

## 7. npm 12 `install-strategy=linked`: результати сумісності

| # | Знахідка | Рішення |
|---|---|---|
| N1 | `esbuild@0.28.2` (транзитивно через Storybook) має `postinstall: node install.js`; строгий режим зупинив `npm install` (`ESTRICTALLOWSCRIPTS`) | скрипт лише перевіряє/оптимізує бінарник і **завантажує його з мережі**, якщо немає платформного пакета `@esbuild/<platform>`. Платформний пакет ставиться через optionalDependencies → `"allowScripts": { "esbuild": false }`. Storybook dev / build / tests працюють. `npm install-scripts deny` не працює для ще не встановлених пакетів — рішення внесено в `package.json` напряму |
| N2 | `stats-gl@2.4.2` (через drei) має жорстку залежність `three ^0.170.0` → **друга копія Three.js** | `"overrides": { "stats-gl": { "three": "^0.187.0" } }` — підтверджений конфлікт, дозволений політикою overrides ([TECH_STACK.md §10](../TECH_STACK.md#10-overrides)) |
| N3 | JSX-аугментація `@react-three/fiber` (`<mesh>` …) не доходить до компіляції: у store поруч із fiber немає `@types/react` | аугментація `declare module 'react'` повторена в `RiftWebGLProbe.tsx`, де `react` резолвиться в `@types/react` workspace-а |
| N4 | Storybook не знаходить `@storybook/react-vite` / addons: ядро в `.store` не бачить залежностей `apps/storybook` | `getAbsolutePath()` через `import.meta.resolve` у `.storybook/main.ts` — офіційний патерн для pnpm / ізольованих встановлень |
| N5 | `tunnel-rat@0.1.2` (через drei) імпортує `react`, **не оголосивши** його (phantom-залежність upstream). Dev-режим це маскував, production-збірка Storybook впала | `resolve.dedupe: ['react', 'react-dom']` у Vite (Storybook і web) — заодно гарантує один React |
| N6 | shadcn CLI самочинно встановлює `cn` і `radix-ui` | розділ 4 |
| N7 | `npm ls` позначає частину посилань у `.store` як `extraneous` | косметика `npm ls` у linked-режимі; `npm ci` і всі збірки проходять |

Відтворюваність: `npm ci` з нуля — exit 0, 531 пакет за ~9 с, **жодного** попередження про install-скрипти.

## 8. Архітектурні перевірки (G5, G9)

Нові правила в `.dependency-cruiser.cjs`:

| Правило | Що забороняє |
|---|---|
| `ui-not-to-apps-or-contracts` (G5) | `packages/ui` → `apps/**`, `packages/contracts`, будь-які інші `@riftroom/*` |
| `ui-npm-allowlist` (G5) | у `packages/ui/src` (крім тестів) — будь-який npm-пакет поза allowlist: react, react-dom, `@radix-ui/react-*`, cva, clsx, tailwind-merge, lucide-react, motion, three, `@react-three/{fiber,drei}`. Покриває й backend-бібліотеки (`@nestjs/*`, `@prisma/*` …) |
| `ui-no-node-builtins` (G5) | Node built-ins у браузерному коді `ui` (у тестах дозволено) |
| `ui-three-only-in-rift` | three / `@react-three/*` поза `packages/ui/src/rift/` |
| `ui-main-entry-not-to-rift` | імпорт `rift/` з решти `ui` |
| `no-storybook-in-production` (G9) | `storybook`, `@storybook/*`, `apps/storybook` з `apps/web`, `apps/api`, `packages/**` |

Негативні фікстури — `scripts/tests/fixtures/ui-arch/`, тест — `scripts/tests/ui-architecture-rules.test.mjs`. Тест копіює фікстуру в тимчасову теку й створює там `node_modules` із порожніми пакетами-замінниками (npm-правила потребують резолвлених пакетів, а `node_modules` не комітиться). 10 тестів доводять, що кожне правило спрацьовує, а дозволені імпорти (React, Radix, clsx, Three.js у `rift/`, `node:fs` у тестах) — ні. `storybook-static/` виключено з аналізу так само, як `dist/`.

## 9. Результати перевірок

| Команда | Результат |
|---|---|
| `npm ci` | ✅ exit 0 |
| `npm run verify` | ✅ |
| `npm run lint` | ✅ 5 workspace-ів |
| `npm run typecheck` | ✅ 6 задач |
| `npm run test` | ✅ ui 37, web 6, contracts 4, api 3, config 5, storybook 5 (Chrome) |
| `npm run build` | ✅ contracts, api, web, storybook |
| `npm run check:arch` | ✅ 0 порушень; 24 тести правил |
| `npm audit --omit=dev --audit-level=high` | ✅ 0 вразливостей |
| `npm audit --audit-level=high` | ✅ exit 0; **0 вразливостей** після override docgen-плагіна (спершу було 4 moderate, див. «Відомі проблеми» №1) |

Перевірки в браузері (вбудований браузер Claude, Chromium):

| Що | Результат |
|---|---|
| Storybook dev: Button, Overview, WebGL | усі interaction-кроки passed, axe — «No accessibility violations found», **0 помилок консолі** |
| WebGL smoke test | `WEBGL2 · ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro) · центр rgba(214, 191, 226, 255)` |
| web dev + NestJS | `API: доступний (riftroom-api)` через проксі Vite; 0 помилок консолі |
| web production (`vite preview`) | ті самі результат і консоль; завантажено лише `index.css`, `index.js`, `inter-latin`, `inter-cyrillic`, `/api/health` — усе з власного origin |

Фактичні розміри JavaScript (production, `gzip -9`):

| Бандл | До (`origin/mvp`) | Після | Примітка |
|---|---|---|---|
| web `index.js` | 284.3 kB / 86.6 kB gzip | 325.4 kB / 100.1 kB gzip | +13.4 kB gzip: Radix Slot / Separator, cva, clsx, tailwind-merge, 3 іконки lucide |
| web `index.css` | 0.5 kB | 31.1 kB / 6.6 kB gzip | Tailwind base + утиліти, `@font-face` |
| web шрифти | — | 224 kB на диску (7 сабсетів) | завантажуються лише потрібні (latin + cyrillic ≈ 67 kB) |
| web: Three.js / Motion / Tooltip | — | **0** входжень | перевірено пошуком `WebGLRenderer`, `MotionConfig`, `TooltipProvider` у бандлі |
| storybook `rift-*.js` (lazy) | — | 945.1 kB / 248.5 kB gzip | three + fiber + drei; завантажується лише story WebGL |
| storybook `iframe-*.js` | — | 1219 kB / 345 kB gzip | рантайм Storybook (dev-інструмент, не деплоїться) |

### Знахідки Stage 3 PR B (Workspace UI)

- **Radix ScrollArea** обгортає вміст у `display: table`, через що довгий текст розширював віджет (1251px замість 380px) замість обрізання. Виправлено в примітиві: `[&>div]:!block` у viewport; перевіряє story `Workspace/Widgets → Chat · Long text`.
- **Container queries** (`@container/workspace`, `@container/widget`) замість media queries: каркас і віджети адаптуються до свого місця; stories Tablet / Mobile рендерять каркас у контейнері потрібного розміру. Рамка контейнера зменшує його ширину, тому для превʼю — `ring`, а не `border`.
- **axe** знайшов і ми виправили: `role="log"` на `<ol>` (перенесено на обгортку), `display: contents` на `<ul>` нижньої панелі (Chrome втрачає семантику списку), ініціали аватара всередині кнопки з `aria-label` (WCAG 2.5.3 — ім'я тепер через `sr-only` текст).
- **Container queries рахують внутрішню ширину** контейнера (без padding / border): поріг розміру обкладинки в Music `dock-shared` — 20rem від внутрішньої ширини віджета (144px від 1440px, 112px на 1280px і планшеті).
- **Music у вузькому Stage** (вікно ~1024px) обрізав керування й чергу: дві колонки тепер від 28rem ширини віджета, а вужчий (мобільний) Stage прокручується. Регресію ловить story `Workspace/Widgets → Music · Stage narrow`.
- **Storybook:** декоратори meta й story складаються, тому композиції з різними обгортками — окремими файлами; `<header>` у віджетах замінено на `div` (не landmark).

### Знахідки Stage 3 PR C (Infinite Rift)

- **R3F і `react/immutability`** (oxlint, правило React Compiler): імперативний цикл кадрів мутує об'єкти Three.js за задумом — правило вимкнено лише у `RiftHeroScene.tsx` з поясненням.
- **JSX-аугментація R3F** повторена в `RiftHeroScene.tsx`: сцену завантажує головний вхід через `import()`, і typecheck web бачить лише цей файл (linked-стратегія, як у PR #5).
- **`frameloop="demand"` і статичний режим:** один кадр — недостатньо для метрик (перший кадр компілює шейдери); статичний режим малює два.
- **Vitest + нові залежності:** перший прогін story-тестів після появи Three.js у stories перезавантажує Vite (оптимізація залежностей) — повторний прогін стабільний.
- **dependency-cruiser:** `dependencyTypesNot: ['dynamic-import']` дозволяє lazy-міст, але лишає заборону статичного імпорту.

## 10. Відомі проблеми

1. ~~**4 moderate вразливості (dev-only)**~~ — **усунено в цьому PR** (зауваження review): `glob` 9–14.0.1 ([GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)) і `minimatch` 7–11.0.0 ([GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249)) приходили через `@joshwooding/vite-plugin-react-docgen-typescript@0.7.0` ← `@storybook/react-vite@10.6.8` (пінить `^0.7.0`). Плагін 0.9.1 (2026-11-05) замінив `glob` на `tinyglobby`, а Storybook підключає його лише за `typescript.reactDocgen: 'react-docgen-typescript'` (у нас типовий `react-docgen`). Безпековий override `"@joshwooding/vite-plugin-react-docgen-typescript": "0.9.1"` → `npm audit`: **0 вразливостей**; Storybook dev / build / story-тести проходять. Відстеження: рядок у [TECH_STACK.md §10](../TECH_STACK.md#10-overrides) з умовою зняття, Dependabot (щотижня) і `npm audit` у CI. `npm audit fix --force` (даунгрейд Storybook до 8.5.3) не застосовувався.
2. **WebGL у CI** — headless Chrome без GPU; `vitest.config.ts` за `CI=true` додає `--use-angle=swiftshader --enable-unsafe-swiftshader` (програмний WebGL лише для власних тестових сцен). Результат CI для цього кроку — у PR. Історії зі справжнім WebGL мають тег `webgl`, і `npm test` у Storybook запускає їх окремим другим проходом (`vitest run --mode webgl`) по одному файлу. Причина: паралельно з іншими файлами кілька програмних контекстів на 2-ядерному раннері іноді не створювались («Error creating WebGL context»), і тест `Cleanup` чекав кадру, якого не було (Stage 4.6, PR #34).
3. **Розмір 3D-чанка** (~248 kB gzip) — переважно three + drei `Line` (three-stdlib). Для фінального `Rift` варто вирішити, чи потрібен drei, чи вистачить власного шейдера.
4. **Попередження в консолі R3F:** `THREE.Clock: This module has been deprecated` — R3F 9.8.2 ще використовує `Clock` з three 0.187; функціонально не впливає.
5. **Дубль `zustand`** (4.5.7 через `tunnel-rat`, 5.1.0 через drei) — у 3D-чанку; наш код Zustand ще не використовує.
6. ~~**`PORT` у середовищі** ламав `npm run dev`~~ — **виправлено в цьому PR** (зауваження review): Turborepo прокидав загальний `PORT` (`passThroughEnv`), і за заданого `PORT` (IDE / preview-інструменти) NestJS займав порт Vite. Тепер API читає лише `RIFTROOM_API_PORT` (типово 3000, з валідацією, `apps/api/src/platform/config/api-port.ts` + тести), `turbo.json` прокидає `RIFTROOM_API_PORT` замість `PORT`, проксі Vite іде за тим самим значенням. Перевірено: `PORT=5173 npm run dev` → API на 3000, web на 5173, `API: доступний`.
7. Перевірка видимого focus-ring (`:focus-visible`) не автоматизована: вона залежить від того, чи має iframe клавіатурний фокус; лишається візуальною в Storybook до Stage 3.

## 11. Що залишилось для Design System (Stage 3)

- Рішення власника: фон D-2, display / mono шрифти D-3, логотип D-11. (D-1 вирішено — Cyan Ion; лишилось довести точні відтінки й градієнт розлому до реалізації Infinite Rift.)
- Остаточні значення токенів і тести контрасту для обраного варіанта; `forced-colors`.
- Решта примітивів 3.3: Label / Field, Textarea, Checkbox, Switch, Dialog, Popover, DropdownMenu, Slider, ScrollArea, Toast.
- `Rift` (`hero`, `compact`, `mark`), reduced-motion, forced-colors — SVG/CSS чи WebGL, за результатами прототипу.
- `WorkspaceFrame` і три стани Workspace у Storybook; stories Auth-екранів.
- Foundations (MDX) — потребує `@storybook/addon-docs`.
- CSP-перевірка UI (`style-src 'self'`, задача 3.7): Radix/Motion пишуть inline-стилі в атрибути — перевірити.
- Візуальна регресія / автоматизація focus-ring.
