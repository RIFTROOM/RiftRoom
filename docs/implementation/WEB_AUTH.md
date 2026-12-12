# Stage 6.7: Web auth на справжньому API (AUTH-1…6)

Вебзастосунок отримав другий адаптер `AuthApiPort` — над API Stage 6.3–6.6. Демо лишається типовим і єдиним у будь-якій збірці. Справжній auth вмикається **тільки локально**: `vite` у режимі розробки + `VITE_RIFTROOM_AUTH_HTTP=enabled`, проти API з `RIFTROOM_AUTH_HTTP=enabled`. Production-guard з [AUTH_LOGIN.md](AUTH_LOGIN.md) не змінено: API з `NODE_ENV=production` відмовляється стартувати з opt-in, а в production-збірці вебу коду справжнього auth немає. Початковий пароль і володіння поштовою скринькою тут не вирішуються. Нових залежностей і міграцій немає.

## 1. Demo і real — ніколи не змішуються

| | demo (типово) | account (локальний opt-in) |
|---|---|---|
| Вибір | `main.tsx`: інакше | `import.meta.env.DEV && VITE_RIFTROOM_AUTH_HTTP === 'enabled'` → динамічний `import('adapters.local-api')` |
| Адаптер | `infrastructure/demo` (без сервера, без БД) | `infrastructure/http/http-auth-api.ts` |
| Сесія | `sessionStorage` цієї вкладки | HttpOnly cookie API; JS її не бачить |
| Підтвердження | код на екрані | посилання з листа (`#token=…`) |

Адаптер обирається один раз, до створення застосунку. Після 401 чи 503 немає жодного переходу на демо. `import.meta.env.DEV` у збірці — константа `false`, тож гілка й чанк local-api видаляються з бандла (CI перевіряє `dist` на рядки адаптера). Chat, Music і стрічка в account-режимі лишаються демоданими цього пристрою.

## 2. Стан сесії — лише від сервера

Новий `GET /api/auth/session` (за тим самим opt-in). Він нічого не змінює:
- `SessionsService.inspect` не оновлює `last_seen_at` і не пише кеш;
- cookie не ставиться й не очищується;
- `Cache-Control: no-store`.

Відповідь `SessionStateResponseSchema` (strict):
- `{ status: 'anonymous' }` — немає cookie, або вона не називає чинну сесію активного акаунта;
- `{ status: 'verification_required' }`;
- `{ status: 'authenticated', user: { id, handle, displayName } }` — без email, ролі й статусу.

Позначка відкликання в Redis має пріоритет. Без кешу вирішує PostgreSQL. Збій сховища дає 503.

Web-стани `AuthStatus`: `restoring | guest | unverified | authenticated | unavailable`.
- Restore і refresh беруть стан тільки з цього endpoint.
- 503 або мережа дають `unavailable`: екран «Сервер недоступний» з повтором. Це **не** guest і не вихід.
- Сесія, якої більше немає, дає guest із повідомленням `session-ended`.
- Пізні відповіді відкидаються за epoch: refresh, що почався до входу чи виходу, нічого не змінить.
- Паралельні refresh об’єднуються в один запит.
- Інша вкладка або повернення до вкладки (`BroadcastChannel` зі сталим словом `changed`, `focus`, `visibilitychange`) лише запускають повторне читання. Дані сесії між вкладками не передаються.
- Account-сесія не має клієнтського терміну дії: коли вона завершилась, каже сервер.

## 3. Guards і маршрути

- `RequireSession` (`/account`):
  - `restoring` — нічого не рендерить;
  - `unavailable` — екран повтору;
  - `unverified` — `/verify?returnTo=…`;
  - guest — `/login?returnTo=…`.
- `GuestOnly` (login, register, forgot): unverified-сесію веде на `/verify`.
- Неверифікований користувач має лише повторне надсилання листа й вихід (`/verify`).
- `returnTo` проходить через `sanitizeReturnTo`: лише шлях цього origin, auth-сторінки ведуть на `/`.

## 4. Форми і посилання

- **Register.** Account-режим вимагає handle (правила сервера). Відповідь нейтральна (202): «якщо адреса може отримати лист…». Серверні відмови `HANDLE_TAKEN` і `PASSWORD_TOO_COMMON` стають помилками полів.
- **Resend і forgot.** Ті самі нейтральні 202.
- **`/verify-email#token=…`** і **`/reset-password#token=…`** (контракти `VERIFY_EMAIL_PAGE`, `RESET_PASSWORD_PAGE`, параметр `token`):
  - токен читається один раз у пам’ять і одразу прибирається з адресного рядка та історії (`replace`);
  - відкриття сторінки нічого не надсилає;
  - verify відбувається лише після кнопки «Підтвердити».
- **Verify не є входом.** Після нього стан **цієї** cookie читається знову. Якщо в цьому браузері відкрита сесія цього акаунта, вона тепер `authenticated`. Інакше — guest із пропозицією увійти.
- **Reset** завершує всі сесії акаунта й нікого не впускає. Після нього стан читається знову (guest), потім вхід із новим паролем.

## 5. Сесії й вихід

- `/account` (account-режим) показує список сесій: пристрій, остання активність, «Ця сесія».
- Можна завершити одну іншу сесію або «Завершити всі інші».
- Поточна сесія завершується лише кнопкою «Вийти» (`POST /api/auth/logout`).
- Нічого не показується виконаним до відповіді сервера.
- Logout зі збоєм (503 чи мережа) лишає користувача в сесії з повідомленням.
- 401 на списку завершує локальну сесію з `session-ended`.

## 6. Безпека адаптера

- Same-origin `/api` з `credentials: 'same-origin'`, `cache: 'no-store'`, `redirect: 'error'`.
- Паролі й токени передаються лише в JSON-тілі, ніколи в URL.
- Кожна відповідь проходить Zod-контракт `@riftroom/contracts`. Будь-що інше (5xx, невідомий статус, зайве поле) стає відмовою, тобто `unavailable`. Це ніколи не «немає сесії» і не успіх.
- Нічого auth-ного не пишеться в local- чи sessionStorage і не логується.

## 7. Локальний запуск

1. API з `RIFTROOM_AUTH_HTTP=enabled` і змінними з README.
2. `RIFTROOM_SESSION_COOKIE_SECURE=false` (http://localhost).
3. Web-origin додано в `RIFTROOM_ALLOWED_ORIGINS` і `RIFTROOM_PUBLIC_WEB_ORIGIN`.
4. Команда:
   ```bash
   VITE_RIFTROOM_AUTH_HTTP=enabled npm run dev --workspace @riftroom/web
   ```
   Vite проксіює `/api` на `RIFTROOM_API_PROXY_TARGET` або `localhost:${RIFTROOM_API_PORT}`.
5. Листи — лише в локальний Mailpit. Необов’язково: `VITE_RIFTROOM_MAILPIT_URL=http://127.0.0.1:8025` показує на `/verify` підказку з посиланням на нього. Приймається лише loopback-адреса (з неї лишається тільки origin); у збірку не потрапляє.

## 8. Тести

- **Контракт:** `session` у `AUTH_ROUTES`, strict-схема стану.
- **API, unit + HTTP** (`session-state.http.test.ts`):
  - лише проєкція;
  - unverified, anonymous для no / malformed / unknown / revoked / idle / suspended;
  - без побічних ефектів (`last_seen_at`, кеш);
  - пріоритет позначки;
  - збій → 503;
  - POST → 404.
- **API, Testcontainers** (`auth-sessions.int.test.ts`): потік anonymous → verification_required → authenticated → anonymous; read-only на PostgreSQL і Redis; без кешу вирішує БД.
- **Web, unit:**
  - HTTP-адаптер на фейковому `fetch`: форма запитів, мапінг 401/429/503, Zod-відмови, жодного секрету в URL;
  - use cases: unavailable, unverified, logout без хибного успіху, refresh / epoch / сигнали, verify і reset перечитують стан, сесії з 401;
  - домен: handle, токен з fragment, account-користувач.
- **Web, інтеграція** (`auth-account.integration.test.tsx`): справжні composition і router із фейковим API.
- **E2E з реальним API** (`apps/web/e2e-real`, workflow `web-auth-e2e.yml`):
  - Playwright у системному Chrome → vite dev → API → PostgreSQL / Redis / Mailpit у тимчасовому compose-проєкті;
  - синтетичні користувачі;
  - сценарій: guard і hostile `returnTo`, нейтральна реєстрація, unverified-вхід, resend, посилання з Mailpit (fragment прибрано, POST лише після кліку), reload, HttpOnly cookie, нічого секретного в JS-сховищах, 503 → «Сервер недоступний» (єдиний змодельований збій), інший пристрій і його завершення, logout із синхронізацією іншої вкладки, reset за посиланням (старий пароль більше не працює), повторне використання посилання;
  - також: production-guard API, лог API без секретів, demo-`dist` без коду адаптера, cleanup контейнерів.
- **Demo E2E** (`npm run test:e2e`) — без змін.

## 9. Обмеження

- Справжній auth лише локальний. Production-увімкнення чекає рішення щодо початкового пароля й володіння скринькою (AUTH_LOGIN.md) та провайдера пошти (A-6).
- Профіль account-режиму показує `@handle`, а не email: endpoint стану навмисно не розкриває адресу.
- Chat, Music і стрічка не прив’язані до акаунта (немає backend).
- ~~Немає realtime~~ — з Stage 7 ([REALTIME.md](REALTIME.md)) сесія, завершена деінде (інший пристрій, «всі інші», скидання пароля), одразу закриває сокет вкладки (`session.ended`) і вкладка перечитує стан. `BroadcastChannel` і фокус лишаються для вкладок цього браузера й для демо.
- Немає зміни email чи пароля з профілю і видалення акаунта.
