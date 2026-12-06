# Модуль Auth — Auth Module & Demo Session UX (Stage 4.6)

> **Дата:** 2026-12-03 · **Гілка:** `feat/mvp-auth-demo-module` → `mvp` · ROADMAP Stage 4.6 · [MVP.md](../MVP.md) §3 · [DESIGN.md](../DESIGN.md) §4 · [SECURITY.md](../SECURITY.md) · PROJECT_STRUCTURE §2.1, §3.5 · [APP_SHELL.md](APP_SHELL.md) · [SOCIAL_MODULE.md](SOCIAL_MODULE.md)
> **Статус:** frontend-модуль `auth` повністю, з одним адаптером — `DemoAuthAdapter`. **Це не production-авторизація:**
> - backend, бази користувачів і JWT немає;
> - листи не надсилаються; коди підтвердження й відновлення показуються на екрані як **демокод**;
> - пароль ніде не зберігається й не перевіряється.
>
> Інтерфейс скрізь каже «Деморежим». Stage 4 **не** завершено (4.7 не почато).

## 1. Архітектура

```
apps/web/src/modules/auth/
├─ domain/
│  ├─ credentials.ts   Email (branded), parseEmail, checkCurrentPassword, checkNewPassword (8–128, без trim),
│  │                   checkConfirmation, parseDisplayName (2–40), parseCode (6 цифр; пробіли й дефіси ігноруються)
│  ├─ forms.ts         validateLogin · validateRegistration · validateVerification · validateResetRequest ·
│  │                   validatePasswordReset → Result<Input, FieldErrors>
│  ├─ session.ts       AuthUser, AuthSession { user, kind: 'demo' | 'account', startedAt, expiresAt }, AuthStatus,
│  │                   createAuthUser, createSession, initialsOf, isExpired
│  ├─ errors.ts        AuthErrorCode (invalid-credentials · email-taken · invalid-code · code-expired · busy · …), AuthNotice
│  ├─ return-to.ts     sanitizeReturnTo, withReturnTo — захист від open redirect
│  └─ result.ts
├─ application/
│  ├─ ports/auth-api.port.ts   AuthApiPort — єдиний порт модуля
│  ├─ state/auth-store.ts      zustand/vanilla: status, session, operation, verification, passwordReset, lastEmail, notice
│  ├─ use-cases/auth-use-cases.ts
│  └─ auth-api.ts              AuthModuleApi { store, useCases }
├─ infrastructure/demo/        createDemoAuthApi — DemoAuthAdapter
├─ presentation/               екрани (lazy-чанк), форми, AuthProvider + оголошення, copy (українська)
├─ tests/                      domain, use cases, контрактний набір AuthApiPort, демо-адаптер
├─ auth.module.ts              createAuthModule({ api, now?, timers? }) — store + use cases + відновлення сесії
└─ index.ts                    публічний API: типи, AuthProvider, useAuthSession, sanitizeReturnTo, loadAuthScreens
```

**Межі (dependency-cruiser):**
- **F2:** `auth` не залежить від жодного іншого модуля. Фікстура-порушення — `scripts/tests/fixtures/web-arch/…/auth/application/to-chat.ts` (правило `web-module-allowlist-auth`).
- **F3b:** `createAuthModule` викликає лише `app/composition`.
- **F4:** модуль не імпортує `platform`. Сховище приходить у демо-адаптер із composition root як `KeyValueStorage`.
- **F7:** `workspace` не імпортує `auth`. Профіль у Sidebar — слот `WorkspaceAccount`, який заповнює `app/workspace/account.ts`.
- **F9:** демо-адаптер підключає лише `app/composition/adapters.demo.ts`.
- **L4 / L8:** стан поза React (`zustand/vanilla`). React-прив'язки — лише в `presentation` і `app`.

**Composition root** (`app/composition`, `app/providers`, `app/workspace`):
- `adapters.ts` — `AppAdapters.authApi: AuthApiPort`; `adapters.demo.ts` — `createDemoAuthApi` над `createBrowserStorage(window.sessionStorage)` (без `window` — пам'ять), `authLatencyMs` 300;
- `create-app.ts` — `createAuthModule({ api })`, `AppDependencies.auth`, `dispose()` закриває модуль (таймери, незавершені операції);
- `AppProviders.tsx` — `AuthProvider` над усім застосунком; `WorkspaceWithAccount` перетворює `useAuthSession()` на `WorkspaceAccount` (`app/workspace/account.ts`);
- `router/routes.tsx` — шість lazy-маршрутів через `loadAuthScreens`, із заголовками сторінок.

Social не імпортує Auth. Автора публікації композер отримує через `ViewerPort` (`modules/social/application/ports/viewer.port.ts`). Його реалізує `app/composition/viewer.ts` над store модуля Auth: гість → `Гість`, демо-профіль → його ім'я та ініціали. Значення кешується за користувачем, тож `useSyncExternalStore` не перерендерює зайве.

## 2. `AuthApiPort`

| Метод | Повертає | Примітка |
|---|---|---|
| `restoreSession()` | `none` · `restored { session }` · `expired` · `invalid` | `invalid` — нечитабельні дані; адаптер їх прибирає |
| `login({ email, password })` | `Result<AuthSession, 'invalid-credentials'>` | один код для будь-якої помилки — не каже, що саме не так |
| `register({ displayName, email, password })` | `Result<CodeDelivery, 'email-taken'>` | сесії ще немає |
| `verify({ email, code })` | `Result<AuthSession, invalid-code · code-expired · no-pending-verification>` | код одноразовий |
| `requestPasswordReset(email)` | `CodeDelivery` | однакова відповідь для будь-якої адреси |
| `resetPassword({ email, code, password })` | `Result<null, invalid-code · code-expired · no-pending-reset>` | |
| `logout()` | `void` | ідемпотентний |
| `startDemoSession?()` | `AuthSession` | **лише демо-адаптер.** Наявність методу = UI у деморежимі |

- Кожен виклик приймає `{ signal }`. Скасування дає `AbortError`, а не результат.
- `CodeDelivery` — `{ channel: 'demo', code }` або `{ channel: 'email', destination }`. Екран Verify / Reset показує код **лише** для `demo` («лист не надсилається»). Текст «ми надіслали код» з'являється лише для `email`, тобто з майбутнім HTTP-адаптером. Фальшивих листів немає.
- **Контракт** (`tests/auth-api.contract.ts`, `describeAuthApiContract`) — 11 перевірок, які має пройти будь-який адаптер: відновлення, вхід, невідомий акаунт, reload + logout, зіпсована сесія, реєстрація з кодом, `email-taken`, reset, скасування, копії замість посилань. Сесія не містить пароля.

## 3. Демо-адаптер (`createDemoAuthApi`)

- **Демопрофіль:** `demo@riftroom.example` («Демо-користувач»). Вхід за цією адресою й **будь-яким** паролем, що проходить форму; або кнопка «Увійти в деморежим».
- Акаунти, створені через Register, живуть **у пам'яті вкладки**. Незавершені реєстрації й скидання пароля теж.
- **Пароль ніколи не читається:** адаптер не зберігає й не порівнює його. Невідома адреса → `invalid-credentials`.
- **Коди:** 6 цифр, діють 15 хвилин, щонайбільше 5 спроб, далі `code-expired`.
- **`sessionStorage`**, ключ `riftroom:auth.demo-session`. Лише несекретний маркер `{ v: 1, kind: 'demo', user: { id, displayName, email }, startedAt, expiresAt }`. Сесія триває 8 годин. Будь-яке інше значення означає `invalid`: його видалено, а користувач — гість.
- **Затримка** `authLatencyMs = 300` (у тестах — 0) показує стани завантаження. `wait()` поважає `AbortSignal`.

## 4. Use cases і життєвий цикл сесії

`login`, `startDemoSession`, `register`, `verify`, `requestPasswordReset`, `resetPassword`, `restoreSession`, `logout`, `getCurrentUser`, а також `cancelPending`, `clearNotice` і `dispose`.

```
          createAuthModule()
                 │ restoreSession()  (status: restoring)
     ┌───────────┼──────────────────────────┐
  none│   restored│ (не прострочена)   expired / invalid
     ▼           ▼                          ▼
   guest ──login / demo / verify──▶ authenticated     guest + notice session-expired / session-invalid
     ▲                                   │  │
     │◀────────────── logout ────────────┘  │ таймер expiresAt
     │◀──────────── notice session-expired ─┘
```

- **Одна операція за раз.** Друга отримує `busy`. Кожна операція має свій `AbortController`. Результат застосовується одним `setState` і відкидається, якщо операцію скасовано або модуль закрито.
- **Винятки адаптера** → `unavailable`, тоді застосунок працює як гість.
- **Таймер закінчення сесії** обмежено `2^31−1` мс. Якщо він спрацював раніше — перезапускається.
- **`logout`** скасовує поточну операцію й очищає стан одразу. Повідомлення `signed-out` з'являється лише для того, хто справді був у системі. Помилки адаптера при цьому ігноруються.
- **`cancelPending`** (вихід зі сторінки форми) не скасовує ні `restore`, ні `logout`.
- **Що переживає вихід:** Chat (чернетки), Music (сесія відтворення) і стрічка — дані пристрою, вихід їх не очищає (перевірено інтеграційними тестами та E2E).

## 5. Маршрути та UX

| Маршрут | Екран | Поведінка |
|---|---|---|
| `/login` | Вхід | email + пароль (показати / сховати), «Забули пароль?», «Створити обліковий запис», «Увійти в деморежим» |
| `/register` | Створення облікового запису | ім'я, email, пароль (≥ 8, пробіли дозволено), повтор → `/verify` |
| `/verify` | Підтвердження email | демокод на екрані → вхід. Відкрито напряму або після reload: «Немає що підтверджувати» + «Зареєструватися» |
| `/forgot-password` | Відновлення пароля | email → `/reset-password` |
| `/reset-password` | Новий пароль | демокод, новий пароль × 2 → `/login` із повідомленням «Пароль оновлено» та заповненим email |
| `/account` | Профіль | аватар, ім'я, «Деморежим», email, час закінчення сесії, пояснення, «Вийти». Гостя веде на `/login?returnTo=%2Faccount` |

- **Екрани — окремий lazy-чанк** (`loadAuthScreens`, ≈ 24 КБ). У початковому чанку лише store, use cases, демо-адаптер, `AuthProvider` і тексти оголошень.
- **`returnTo`.** Кнопка «Увійти» в Sidebar / верхній панелі несе поточну сторінку. `sanitizeReturnTo` відкидає:
  - усе, що не починається з `/`;
  - `//…` і `/\…`;
  - керівні символи та `\`;
  - інший origin;
  - auth-маршрути;
  - довжину понад 512 символів.

  У всіх цих випадках перехід іде на `/`.
- **`GuestOnly`** — єдине перенаправлення після входу: авторизований користувач на будь-якій формі йде на `returnTo` (`replace`). Тож «Назад» / «Вперед» не показує форму входу тому, хто вже увійшов.
- **`RequireSession`** (`/account`): гостя — на вхід. Якщо сесія закінчилася на цій сторінці (вихід або закінчення строку) — на Головну.
- **Головна, Музика й Чат відкриті без входу.** Жодне продуктове рішення не робить вхід обов'язковим.
- **Reload:** демосесія відновлюється з `sessionStorage`. Незавершена реєстрація чи скидання пароля — ні (вони лише в пам'яті), і екран чесно це пояснює.
- **Неіснуючі шляхи** (`/login/extra`) → «Сторінку не знайдено».

### Інтеграція з App Shell
- **Sidebar.** Замість «Гість · Увійти» тепер аватар з ініціалами, ім'я, підпис «Деморежим» і посилання на `/account` (`aria-label` «Профіль: Ім'я, Деморежим»). Поки триває `restoring`, слот порожній — без мигання «Гість».
- **Телефони** (нижня панель без профілю): той самий слот як аватар у верхній панелі (`HeaderAccount`, лише нижче `@3xl`).
- **Social Feed:** структура не змінювалася. Змінилося лише джерело автора — `ViewerPort`.

## 6. Безпека

| Вимога | Як виконано |
|---|---|
| Пароль не в localStorage / sessionStorage / cookies / логах / URL / телеметрії | форма читає пароль із `FormData` лише для валідації. Адаптер його не зберігає й не читає. Немає `console.*`, немає телеметрії. Форми — `POST` без `action` + `preventDefault`. E2E перевіряє sessionStorage, localStorage, `document.cookie` і URL після входу, реєстрації та скидання |
| `sessionStorage` — лише несекретний маркер | E2E перевіряє точний набір ключів запису (`v, kind, user{id, displayName, email}, startedAt, expiresAt`) |
| Не імітувати production-auth | значок «Деморежим» на кожній формі, примітка про пароль, пояснення в профілі. `kind: 'demo'` у сесії |
| Не імітувати надіслані листи | `CodeDelivery.channel = 'demo'` → демокод на екрані з «лист не надсилається». E2E перевіряє, що тексту «надіслали» немає |
| Немає open redirect | `sanitizeReturnTo` (unit + інтеграційні тести + E2E з `//evil.example`, `https://…`, `/\…`, `/login`) |
| Немає перебору кодів | 5 спроб на код, потім `code-expired` |
| Однакова відповідь reset для будь-якої адреси | контрактний тест |

## 7. Доступність

- Семантичні `<form noValidate>`, `<label for>`, `autocomplete`: `username`, `current-password`, `new-password`, `one-time-code`, `name`. Для менеджерів паролів на Reset є прихований `username`.
- **Помилки:**
  - під полем, через `aria-describedby` + `aria-invalid`;
  - фокус переходить на перше невалідне поле (`flushSync`, далі `focus`);
  - загальна помилка — `role="alert"`, прогрес — `<output>`; обидва регіони присутні завжди.
- **Зайнята форма:** кнопка `aria-disabled` (лишається у фокусі), поля `readOnly`. Без `disabled`, тож фокус не губиться.
- **Початковий фокус** — на першому полі (`useInitialFocus`, без `autoFocus`).
- **Пароль:** перемикач видимості з `aria-pressed` + `aria-controls`; підказка про Caps Lock у `aria-describedby`. Вставку не заблоковано (E2E). `alert()` немає.
- **`AuthAnnouncer`** — один `aria-live="polite"` на весь застосунок. Він оголошує вхід, вихід і відмову у відновленні сесії. Повідомлення, що виникло ще до монтування регіону, оголошується після монтування (знайдено E2E).
- **Контраст:** розділювач «або» — `muted-foreground`. `subtle-foreground` (3.99:1) Storybook axe відхилив. axe чисто на всіх формах, на формі з помилками та в профілі (E2E).
- **Рух:** `motion-safe:animate-spin` для спінерів. Розмітка не зсувається: регіони повідомлень завжди в DOM, висота полів — 44 px.

## 8. Адаптивність

`AuthLayout` (`@riftroom/ui`): колонка `max-w-[400px]`; на телефоні вирівняна вгору, з `sm` — по центру. Поля й кнопки мають `h-11`, `text-base`, тож iOS не збільшує масштаб.

E2E проходить 9 розмірів: 2560×1440, 1920×1080, 1440×900, 1280×720, 1024×768, 768×1024, 430×932, 390×844 і 320×640. Перевіряється:
- `/login`, `/register`, Головна після входу й `/account` без горизонтального переповнення;
- усі поля й кнопки ≥ 44 px;
- форма в межах екрана.

Окремо `auth.mobile.spec.ts` (touch, 320 / 390 / 430) проходить повний сценарій через аватар у верхній панелі.

**Stage 4.7 ([RESPONSIVE_A11Y_HARDENING.md](RESPONSIVE_A11Y_HARDENING.md)):** `AuthLayout` враховує safe areas — відступи `max(дизайн-відступ, env(safe-area-inset-*))` з усіх боків, тож форма не заходить під виріз і home indicator (H-6). Правила `DemoAuthAdapter` не змінювались.

## 9. Тести

| Рівень | Де | Що |
|---|---|---|
| Unit | `modules/auth/tests/domain.test.ts` | email, пароль (межі, кодові точки, пробіли), ім'я, код, форми, сесія, `sanitizeReturnTo` |
| Unit | `tests/use-cases.test.ts` | кожен use case, конкурентність (`busy`), скасування, dispose, таймер закінчення, logout під час операції, винятки адаптера |
| Контракт | `tests/demo-auth-api.test.ts` | `describeAuthApiContract` + специфіка демо: ліміт спроб, строк коду, латентність, зіпсоване сховище |
| Інтеграція | `app/auth.integration.test.tsx` | 12 сценаріїв на справжньому `createApp` + `AppRoot` |
| Інтеграція | `app/composition/viewer.test.ts`, `app/workspace/account.test.ts` | місток Auth → Social / Workspace |
| UI | `packages/ui/src/components/auth.test.tsx` | `PasswordInput`, `AuthMessages`, `DemoCode`, `AuthLayout` |
| Storybook | `apps/storybook/src/stories/Auth.stories.tsx` | Login, LoginErrors, LoginBusy, Register, VerifyDemo, Account — play-функції + axe (`a11y.test: 'error'`) |
| E2E | `apps/web/e2e/auth.spec.ts`, `auth.mobile.spec.ts` | 28 тестів, перелік нижче |
| Архітектура | `scripts/tests/web-architecture-rules.test.mjs` | F2 для `auth` |

**E2E-сценарії:**
- Login → Home;
- невідомий акаунт;
- Register → Verify → Home;
- політика пароля;
- Forgot → Reset;
- Demo → Reload;
- Demo → Chat → Music (чернетка й відтворення);
- Social-автор;
- Logout → Guest (чернетка, відтворення, `/account` знову закрито);
- Back / Forward;
- прямі посилання й Not Found;
- `returnTo`;
- уже авторизований користувач;
- невалідна та прострочена сесія;
- лише клавіатура;
- axe;
- 9 розмірів;
- мобільний сценарій.

Без `skip`, без `waitForTimeout`, без повторів, без скріншотів, відео і трейсів.

## 10. Заміна на backend (Stage 6)

> **Реалізовано в Stage 6.7** — див. [WEB_AUTH.md](WEB_AUTH.md). Відмінності від плану нижче: `restoreSession` = `GET /api/auth/session`; CSRF-токена немає (захист — перевірка Origin API + SameSite); підтвердження й скидання — посиланнями з листа (`confirmEmail`, `resetPasswordWithLink`), а не кодом; HTTP-адаптер підставляється лише локальним opt-in, production лишається демо.

1. `infrastructure/http/http-auth-api.ts` реалізує `AuthApiPort` над `platform/http`: cookie-сесія `HttpOnly; Secure; SameSite`, CSRF-токен, `restoreSession` = `GET /auth/session`. Сам адаптер нічого не пише у Web Storage.
2. `CodeDelivery` → `{ channel: 'email', destination }`. Екрани Verify / Reset самі покажуть «ми надіслали код» замість демокоду.
3. `startDemoSession` не реалізується. Тоді кнопка «Увійти в деморежим», значок і примітки зникають (`canStartDemoSession = false`).
4. `adapters.ts` (production) підставляє HTTP-адаптер. Domain, application, presentation, маршрути й App Shell не змінюються. Контрактний набір запускається проти HTTP-адаптера з тестовою поштовою скринькою (`codeOf`).
5. Логіка, що лишається на сервері: хешування паролів, rate limiting, блокування, ротація сесій, підтвердження email, одноразові токени скидання.

## 11. Обмеження

- **Це демо.** Пароль не перевіряється. Будь-хто, хто знає адресу демопрофілю або створеного в цій вкладці профілю, увійде з будь-яким паролем, що проходить форму.
- Створені профілі, незавершені реєстрації й запити скидання зникають із перезавантаженням вкладки. Демосесія — ні (вона в `sessionStorage` до закриття вкладки).
- Сесія не спільна між вкладками (`sessionStorage`). Синхронізації виходу між вкладками немає.
- Немає керування сесіями, зміни email чи пароля з профілю, видалення акаунта, OAuth.
- Дані Chat, Music і стрічки не прив'язані до користувача: вихід їх не очищає. Прив'язка — з backend.
- `MVP.md` раніше виключав верифікацію email і відновлення пароля з інтерфейсу. Бриф Stage 4.6 явно їх вимагає, тому вони показані як **локальні демо-сценарії** з явним «лист не надсилається». `MVP.md` оновлено відповідно.
