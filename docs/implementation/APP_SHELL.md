# App Shell — Apple-inspired редизайн (PR 1 із 3)

> **Дата:** 2026-12-02 · **Гілка:** `feat/mvp-apple-inspired-redesign` → `mvp` · рішення **D-15** (DESIGN §9) · ADR-0003, [ADR-0006](../decisions/0006-stable-docking.md) · [WORKSPACE_DOMAIN.md](WORKSPACE_DOMAIN.md), [STABLE_DOCKING.md](STABLE_DOCKING.md), [CHAT_MODULE.md](CHAT_MODULE.md), [MUSIC_MODULE.md](MUSIC_MODULE.md)
> **Статус:** перший із трьох PR редизайну — дизайн-токени й App Shell. Stage 4 **не** завершено.
> **PR 3/3 (`feat/mvp-chat-music-integration`) — редизайн завершено:** сторінки Chat і Music, компактний «Зараз грає», міні-плеєр — [CHAT_MUSIC_PAGES.md](CHAT_MUSIC_PAGES.md).
> **PR 2/3 (`feat/mvp-social-feed-ui`):** Social Feed UI — композер, типи постів, меню поста, Friends Activity у контекстній панелі — [SOCIAL_MODULE.md](SOCIAL_MODULE.md). Зміни App Shell позначено нижче «PR 2».
>
> Що працює в цьому PR:
> - Головна — соціальна стрічка на демо-даних;
> - Chat — окремий розділ;
> - Music — «Зараз грає» в контекстній панелі.
>
> Infinite Rift вимкнено з інтерфейсу.

> **2026-12-25 (D-18):** рамку, відступи, поверхні й адаптивність замінено плаваючими віджетами над обкладинкою; опис нижче — історія — [SITE_REDESIGN.md](SITE_REDESIGN.md).

## 1. Чому відмовились від Rift-центричного Workspace

RIFTROOM насамперед соціальна мережа: публікації, спілкування, друзі, музика. Спільне прослуховування — важлива, але не центральна функція. Попередній Workspace мав інші акценти:
- порожній Stage із розломом — декоративна зона замість контенту;
- Chat і Music постійно займали ліву колонку.

Новий затверджений макет ставить у центр **стрічку**. Музика стає компактною контекстною панеллю, Chat — окремим розділом. Розлом (3D, світіння, glass) суперечить напряму **Apple-inspired Dark Minimalism**: нейтральна графітова палітра, непрозорі поверхні, жодних кольорових акцентів, текстур і декоративного WebGL.

## 2. Аналіз Workspace перед зміною

| Механізм | Рішення | Чому |
|---|---|---|
| Інваріанти domain: модуль ніколи не у двох місцях; URL визначає Stage; `computeLayout` | **без змін** | це логіка, а не вигляд. Новий shell лише інакше її показує |
| Маршрути `/`, `/chat`, `/chat/:conversationId`, `/music` | **без змін** | deep links, Back / Forward, reload працюють як раніше |
| Dockable registry (`DockableDefinition`), use cases `openInStage` / `returnToDock`, preferences | **без змін** | |
| Стан поза React (ADR-0006): чернетки й пошук Chat, сесія відтворення, прокрутка (`SurfaceMemory`) | **без змін** | перевірено тестами (§8) |
| Stage | **головна область** | на `/` — Головна (стрічка, слот `home`), інакше — сторінка модуля |
| Dock | **контекстна панель** праворуч | лише модулі з `inContextPanel` (Music → «Зараз грає»). Chat поза головною областю «у Dock» за моделлю, але не показується: доступ через Sidebar |
| `WorkspaceStage.rift`, `WorkspaceFrame.background`, glass | **знято з App Shell** | див. §6 |

Presentation-зміни:
- `DockableSurface.inContextPanel` — новий прапорець;
- `WorkspaceContextValue.home` — слот Головної;
- фокус після переміщення чекає, поки lazy-поверхня змонтується (`SurfaceFrame.onReady`).

Domain і application Workspace, Chat і Music **не змінювались**.

## 3. App Shell

```
┌──────────┬──────────────────────────────────────────┬────────────────┐
│ RIFTROOM │      [ Пошук — незабаром ]          Демо 🔔 │                │
│ Головна  ├──────────────────────────────────────────┤  Зараз грає    │
│ Пошук ·  │  Головна                                 │  (Music)       │
│ Музика   │  Музика, друзі й усе, що відбувається…   │                │
│ Чат      │  ┌ пост ┐                                │                │
│ Друзі ·  │  ┌ пост ┐                                │                │
│ Збереж. ·│  …                                       │                │
│──────────│                                          │                │
│ Г  Гість │                                          │                │
└──────────┴──────────────────────────────────────────┴────────────────┘
```

**Sidebar** (`NavigationSidebar`):
- логотип (wordmark);
- Головна, Пошук, Музика, Чат, Друзі, Збережене;
- профіль унизу.
- Розділів без бекенду ще немає: Пошук, Друзі й Збережене стоять **disabled** з видимою позначкою «незабаром», яка входить і в доступну назву.
- Active — світліша поверхня; hover — м'якша.
- Без auth профіль — «Гість · Увійти» (веде на `/login?returnTo=<відкрита сторінка>`). З демосесією (Stage 4.6) — аватар з ініціалами, ім'я, «Деморежим» → `/account`; слот `WorkspaceAccount` заповнює `app/workspace/account.ts` ([AUTH_MODULE.md](AUTH_MODULE.md)).
- Пункти в Header не дублюються.

**Верхня смуга** (`WorkspaceHeader`):
- глобальний пошук — disabled, з поясненням «незабаром»;
- сповіщення — disabled;
- позначка «Демо-дані» (MVP.md §4).

**Головна область:** Головна = `FeedWidget` — заголовок сторінки, підзаголовок і стрічка; уся сторінка прокручується як одне ціле. Сторінки модулів лежать на м'якій картці `surface-1`.

**Контекстна панель:** «Зараз грає» (Music; **PR 3:** компактний компонент без черги — [CHAT_MUSIC_PAGES.md §4](CHAT_MUSIC_PAGES.md#4-compact-now-playing-контекстна-панель)). **PR 2:** під «Зараз грає» — Friends Activity («Друзі зараз») через слот `WorkspaceContextValue.panel`. На `/music` у панелі лише Friends Activity (у PR 1 панелі там не було). Модель `computeLayout` не змінювалась.

### Адаптивність (container queries `WorkspaceFrame`)

| Ширина | Компонування |
|---|---|
| ≥ 80rem (1280+) | Sidebar 248 px з підписами · головна · панель `clamp(320px, 22cqw, 360px)` |
| 64–80rem (1024–1279) | рейка 72 px (іконки + підказки) · головна · панель 300 px |
| 48–64rem (768–1023) | рейка 72 px · головна на всю ширину · міні-плеєр під нею; панелі немає (PR 2: Friends Activity — смуга над стрічкою) |
| < 48rem | смуга з логотипом · головна (стрічка на всю ширину) · міні-плеєр · нижня панель (Головна · Музика · Чат); PR 2: Friends Activity — смуга над стрічкою |

Перевірено геометрією в Playwright на 2560×1440, 1920×1080, 1440×900, 1280×720, 1024×768, 768×1024 і на mobile 320–430. Горизонтального overflow немає ніде.

**Stage 4.7 — hardening ([RESPONSIVE_A11Y_HARDENING.md](RESPONSIVE_A11Y_HARDENING.md)):**

- **Підказки рейки** портуються в `<nav>` (`TooltipContent container`), тобто всередину контейнера `workspace`. Раніше, портовані в `body`, вони не бачили container queries: на 1440+ підказка дублювала видимий підпис, на телефоні з'являлась над нижньою панеллю. Тепер — лише на рейці 72 px.
- **Safe areas:** `viewport-fit=cover`; рамка відступає на `env(safe-area-inset-*)` зверху й з боків, на ≥ 48rem — і знизу; нижня панель телефона доходить до краю, а її пункти — над home indicator.
- **Набір тексту на телефоні** (`pointer: coarse`, рамка < 48rem): поки поле має фокус, міні-плеєр і нижня панель ховаються (`:has(:focus)`), щоб композер лишався над клавіатурою; `interactive-widget=resizes-content` стискає layout під клавіатуру (Android). Після blur усе повертається; чернетка зберігається.
- Комірки сітки мають `data-slot="workspace-navigation"` і `workspace-mini-player`.

## 4. Design System (D-15)

| Токен | Значення | Роль |
|---|---|---|
| `background` / `stage` | `#0B0B0D` (`oklch(0.151 0.004 286)`) | фон застосунку, головна область |
| `sidebar` (новий) | `#141416` | Sidebar |
| `surface-1` / `-2` / `-3` | `#1C1C1E` / `#242426` / `#303033` | картки й панелі / поля / hover і selected |
| `border` / `border-strong` | `#343438` / `#707075` | тонкі лінії / межі полів (≥ 3:1) |
| `foreground` / `muted-foreground` | `#F5F5F7` / `#A1A1A6` | текст / вторинний текст (AA) |
| `subtle-foreground` (новий) | `#707075` | третинне: іконки, disabled, великий текст (≥ 3:1, **не** для основного тексту) |
| `primary` / `primary-foreground` | `#FFFFFF` / `#111111` | акцент лише для активних дій |
| `signal` | `#F5F5F7` | фокус, активні стани — білий, не колір |

- Хрома всіх UI-токенів ≤ 0.008 (ледь холодний графіт): **жодного cyan, blue чи purple**. `tokens.test.ts` вимагає ≤ 0.01, E2E перевіряє обчислені кольори всієї сторінки.
- Glass-токени й утиліта `glass-surface` (PR D2.5) видалені.
- Межі мінімальні: картки відділяються тоном поверхні, а не рамкою. Помірні радіуси: 16 px для карток і вкладень, 8 px для пунктів навігації.
- Типографіка — Inter (D-3). Заголовок сторінки — `display`, semibold; імена — semibold; вторинне — `muted-foreground`.

## 5. Головна — соціальна стрічка (фундамент)

Модуль `apps/web/src/modules/social/`. Він уже був у FE-модулях PROJECT_STRUCTURE §3.3; дозволена залежність F2 — `auth` (не використовується: автор публікацій приходить через `ViewerPort` із composition root, Stage 4.6).

- **domain:**
  - `Post`, `PostId`, `PostAttachment` (трек, зображення, рекомендація), `PostOrigin`;
  - `createPost` — валідація;
  - `newestFirst` — порядок стрічки.
- **application:**
  - `FeedPort`;
  - `FeedState` (`zustand/vanilla`): пости, статус, лайки;
  - use cases `loadFeed` (дедуплікація, повтор після помилки), `toggleLike`, `dispose`.
- **infrastructure/demo:** `createDemoFeed` (5 постів) + контрактний набір `describeFeedContract` (F9d).
- **presentation:** `FeedSurface` → `FeedWidget` (`@riftroom/ui`).

**Чесні дії:**
- «Подобається» працює локально (стан у пам'яті);
- коментарі й «Поділитися» — disabled з назвою «… — незабаром»;
- жодних HTTP-запитів.

**Зображень у репозиторії немає:** «фото» — монохромна SVG-ілюстрація з доступною назвою.

**PR 2 — виконано:** композер, пост «кімната прослуховування», Friends Activity у контекстній панелі, меню поста — [SOCIAL_MODULE.md](SOCIAL_MODULE.md).

## 6. Infinite Rift — видалено (Stage 4.6, D-16)

- Спершу (PR 1/3) розлом лише вимкнули через композицію: `WorkspaceView` не рендерив ні `Rift`, ні фоновий шар, а компонент лишався в коді.
- **2026-12-03 власник вирішив прибрати його повністю** (D-16). Cleanup зроблено в PR #34 (Stage 4.6):
  - `@riftroom/ui`: `Rift` (hero / compact / mark), вхід `rift-3d`, токени `rift-*`, утиліта `rift-vignette`, анімація `rift-breathe`, слот `WorkspaceFrame.background`;
  - залежності `three`, `@react-three/fiber`, `@react-three/drei`, `@types/three` і override `stats-gl`;
  - Storybook-історії Rift і WebGL smoke test, SwiftShader у Vitest;
  - правила `ui-three-only-in-rift`, `ui-main-entry-not-to-rift` і скрипт `check-web-bundle.mjs`. Замість них фікстура `to-three.ts` доводить, що Three.js у `@riftroom/ui` тепер відхиляє `ui-npm-allowlist`;
  - прапорець domain `layout.showRift` та його інваріант;
  - гліф на екранах статусу (404, помилки) замінено wordmark RIFTROOM, як і на Auth.
- PR #22 (blur для Rift) не включено: застарів зі зміною напряму.

## 7. Доступність

- Landmarks:
  - один `banner` (верхня смуга);
  - `navigation` «Основна навігація»;
  - `main` «Головна область»;
  - `complementary` — контекстна панель.
- Стрічка — ARIA `feed` зі статтями (`aria-posinset` / `aria-setsize`), заголовком автора та `<time dateTime>`.
- **Фокус** після переміщення:
  - на заголовок відкритої сторінки;
  - після «Згорнути музику» — на «Зараз грає»;
  - після «Закрити чат» — на «Головна».
- `aria-live` оголошує зміни: «Чат відкрито», «Чат закрито», «Музику згорнуто в панель «Зараз грає»».
- **Label in name (WCAG 2.5.3):** пункти «незабаром» і профіль іменуються видимим текстом, без `aria-label`, що з ним розходиться.
- **PR 2:**
  - композер — `region` «Нова публікація», помилка `role="alert"` через `aria-describedby`, `aria-live` після публікації;
  - меню поста з клавіатури; після «Сховати» фокус на «Повернути», після «Повернути» — на меню, після «Видалити» — на стрічку;
  - присутність друзів дублюється текстом;
  - смуга Friends Activity фокусована, тож гортається клавіатурою.
- axe (WCAG 2.2 AA) чистий на `/`, `/chat/c1`, `/music` і в усіх Storybook-stories.
- Reduced motion: у стані спокою на сторінці немає жодної анімації.
- **Stage 4.7:**
  - forced colors (Windows High Contrast) — фокус видно як `2px solid Highlight` outline на всіх `:focus-visible`: кільця `ring-*` (box-shadow) у цьому режимі зникають;
  - поля вводу на touch — не менше 16px (iOS не масштабує сторінку при фокусі);
  - axe чистий на всіх 11 маршрутах у 9 розмірах; 200 % zoom і text spacing — без втрати вмісту.

## 8. Продуктивність (production-збірка, Playwright, Apple M1 Pro)

| | До (Rift-Workspace) | Після (App Shell) |
|---|---|---|
| Робота головного потоку в простої, з GPU (3 с) | 62–114 мс (WebGL-цикл 30 fps) | **1–2 мс** |
| Long tasks при старті, з GPU | 91–109 мс | **немає** |
| `canvas` / запити 3D-чанка | 1 / 2 | **0 / 0** |
| CLS | 0 | 0 |
| Навігація Чат ↔ Головна, медіана: 1920 без GPU | 34 | 39 |
| те саме: 1440 @2× з GPU | 47 | 34 |
| те саме: 2560 @2× з GPU | 47 | 35 |
| те саме: 390 @3× без GPU | 68 | 80 |
| Перше відкриття Chat | 62–95 мс | 78–100 мс |
| Стартовий бандл (gzip) | 142.17 kB | **132.34 kB** |

- **Знайдено й виправлено регресію першого відкриття Chat** (363 мс на desktop, 867 мс на mobile).
  - **Причина:** `React.lazy` призупиняє перший рендер навіть уже завантаженого модуля, і React відкладає показ (~300 мс). Раніше Chat рендерився на Головній у Dock, тож це було непомітно.
  - **Виправлення:** `app/workspace/preloadable.tsx` — попередньо завантажені поверхні рендеряться синхронно.
- На mobile повернення на Головну тепер рендерить стрічку замість порожнього Stage (+~12 мс).

## 9. Тести

- **ui:**
  - токени D-15 (нейтральність, порядок поверхонь, AA);
  - `FeedWidget` (сторінка, feed, чесні дії, стани);
  - Stage `home`.
- **web:**
  - модуль `social` (domain, use cases, контракт порту);
  - `feed.integration` (Головна, лайки, повернення зі сторінки модуля з фокусом);
  - оновлено `workspace.integration`, `stable-docking`, `chat` / `music.integration`, `AppRoot`.
- **Storybook:** Workspace (Home / Chat page / Music page / Desktop / Tablet / Mobile), Navigation (клавіатура), прототип D-2 (позначено «замінено D-15»).
- **Playwright:**
  - `shell.spec` — геометрія на 6 розмірах; сторінки модулів замість Головної зі збереженням чернетки й сесії, reload; клавіатура й disabled «незабаром»; нейтральна палітра;
  - `workspace.spec` — Головна, Chat, Music, чернетки, прокрутка, Back / Forward, deep links, клавіатура, axe, reduced motion;
  - `mobile.spec` — 4 розміри.

## 10. Обмеження й наступні PR

- **PR 2 — Social Feed UI:** виконано — [SOCIAL_MODULE.md](SOCIAL_MODULE.md) (там і його обмеження).
- **PR 3 — Chat / Music integration — виконано** ([CHAT_MUSIC_PAGES.md](CHAT_MUSIC_PAGES.md)); початковий план:
  - компактний плеєр за макетом (чесні «попередній / наступний», доступ до черги, назва «Зараз грає»);
  - сторінки Chat / Music в App Shell;
  - mobile-навігація;
  - розширення E2E.
- Пошук, Друзі, Збережене, сповіщення, профіль — disabled до відповідних модулів і бекенду.
- ~~Legacy Rift лишається в коді~~ — видалено в Stage 4.6 (§6).
