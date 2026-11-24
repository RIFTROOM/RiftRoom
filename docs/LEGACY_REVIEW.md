# RIFTROOM — огляд попередньої версії (Legacy Review)

> **Статус:** Stage 0. Документ фіксує, що було прочитано в попередній версії RIFTROOM і як кожне рішення оцінено для нової реалізації.
> Попередній репозиторій — **джерело вимог, а не коду**. Жоден вихідний файл, конфігурація, lockfile чи фрагмент історії git не копіювався. У старому репозиторії нічого не змінювалось.

## 1. Джерело

| Параметр | Значення |
|---|---|
| Репозиторій | `RIFTROOM/RiftRoom-legacy` (колишній `RIFTROOM/RiftRoom`; на момент огляду перейменування вже виконано) |
| Гілка | `dev` |
| Commit | `3be6dedd8c1f2ece67f72a246ba11fcacc1314cd` — «Merge pull request #18 from RIFTROOM/feat/ui-storybook», 2026-11-18 (збігається з останнім відомим перевіреним commit) |
| Спосіб доступу | read-only `git clone --depth 1` у тимчасову папку поза проєктом; GitHub API (`gh`) недоступний — CLI не автентифікований |
| Дата огляду | 2026-11-24 |

Стан на GitHub під час огляду: `RIFTROOM/RiftRoom` ще не містив жодної гілки; `RIFTROOM/RiftRoom-legacy` містить `dev`, `feat/*` і гілки Dependabot. Згодом у `RIFTROOM/RiftRoom` створено новий фундамент (`main`, `dev`, `mvp`, commit `dea055a`), не пов'язаний зі старою історією.

### Локальний ранній прототип (не використовувався)

Під час огляду знайдено локальну копію **іншого, раннього прототипу** (3 коміти від 2026-11-10: npm workspaces, `apps/web`, `apps/api`, `packages/shared`, TypeScript 7). Це не репозиторій із `dev` / `3be6dedd`, тому він **не використовувався** як джерело. Важливо: його `origin` вказує на `https://github.com/RIFTROOM/RiftRoom.git` — тобто на **новий** репозиторій. Push із такої копії зламає вимогу чистої історії (див. [README.md](../README.md#ключові-ризики)).

## 2. Прочитані документи

| Документ | Прочитано | Примітка |
|---|---|---|
| `README.md` | повністю | |
| `ARCHITECTURE.md` | повністю | |
| `apps/api/README.md` | повністю | |
| `apps/shell/README.md` | повністю | |
| `packages/contracts/README.md` | повністю | зокрема таблиця відкритих питань контрактів |
| `packages/ui/README.md` | вибірково: структура, токени, теми, розділи компонентів за заголовками | детальні специфікації старих компонентів не потрібні — дизайн створюється з нуля |
| `packages/ui/CONTRIBUTING.md` | повністю | |
| `docs/architecture/backend.md` | повністю | |
| `docs/architecture/realtime.md` | повністю | |
| `docs/architecture/security.md` | повністю | |
| `docs/architecture/dependencies.md` | повністю | |
| `docs/architecture/deployment.md` | повністю | |
| `docs/architecture/monorepo.md` | повністю | |
| `docs/architecture/decisions/*.md` | усі 19 ADR + індекс | |
| `docs/stage-4-checklist.md` | повністю | |
| `docs/architecture/micro-frontends.md` | **не читався повністю** | Micro-Frontends відхилено; суть відома з ADR-0002/0003/0004/0017/0018 |
| `tests/e2e/README.md` | частково | |

**Недоступних джерел із запитаного переліку немає.**

## 3. Оцінка ADR

Позначення: ✅ зберегти як принцип · 🔄 переосмислити · 🗑 застаріло · ⛔ суперечить новій архітектурі.

### Обов'язкові для огляду

| ADR | Суть у старій версії | ✅ Зберегти як принцип | 🔄 Переосмислити | 🗑 Застаріло | ⛔ Суперечить новій архітектурі |
|---|---|---|---|---|---|
| **0005 Modular Monolith** | NestJS-моноліт, модулі з `index.ts`, фасади, події після коміту, BullMQ, CLS-транзакції, злиття Profiles → users, Messages → chat | моноліт; публічний API модуля; фасади / події після коміту / jobs; use case = межа транзакції; злиття модулів; відмова від CQRS / outbox на старті | шари → повний **гексагон**: порти оголошує споживач, адаптери до чужих фасадів — в infrastructure; транзакції через порт `UnitOfWork`, а не декоратор `@Transactional()` в application | шар `events/` як окрема папка (події — частина публічного API модуля) | — |
| **0006 Zod Contracts** | `packages/contracts` — єдине джерело Zod-схем REST / WS / Track / manifest; snapshot JSON Schema; без Orval / OpenAPI | Zod як єдине джерело транспорту; `StandardSchemaValidationPipe` (перевірено в Nest 12.6); snapshot-тести; OpenAPI — пізніше з Zod | межа: контракти — **транспорт**, не доменні моделі; domain має власні типи, мапінг в адаптерах; дозволена одна чиста функція семантики (`expectedPositionMs`) з тест-векторами | схеми runtime manifest | `RemoteDefinition`, `PlatformApi` у `remote-kit` |
| **0007 Cookie Sessions** | opaque 256-біт токен у `__Host-rr_session`, хеш у Postgres, кеш у Redis, sliding 30 / max 180 днів, ротація раз на 24 год | opaque-токени, HttpOnly cookie, хеш у БД, миттєвий revoke, same-origin, Origin allowlist | абсолютний термін (пропозиція 90 днів); **періодична ротація прибрана з MVP** (гонки між вкладками); сесія перевіряється через порт `SessionValidator` | — | «Remotes не бачать токен» — Remotes більше немає |
| **0008 Server-authoritative Sync** | стан у Redis, Lua, час Redis `TIME`, команди + повні знімки з `version`, `startAt = now + 400 мс`, пороги дрейфу 250 / 1000 мс, heartbeat 5 с, BullMQ кінець треку з version-guard, host grace 30–60 с | **ключова ідея повністю:** сервер — джерело правди, час Redis, знімки з версією, відтворення без host | усі числа — **гіпотези для вимірювання**; guard кінця треку — за `playbackEpoch` + `queueItemId` (у старій моделі зміна host збільшувала `version` і скасовувала б перехід); окремий `queueRevision` для черги | — | алгоритм у Shell і `attachController` через Platform API |
| **0009 Music Provider / Playback Engine** | три шари: backend `MusicProviderAdapter`, frontend `PlaybackDriver` + `DriverRegistry`, `PlaybackEngine` у Shell; `SyncController`; `Track` / `TrackSource` / `ProviderCapabilities`; `local-audio` | триярусна модель; провайдер-незалежний `Track`; capabilities визначають допуск у кімнату; `local-audio` для тестів | engine — модуль `playback` у єдиному застосунку, створюється composition root; **активний контролер** (`local` / `room`) і `PlaybackControlPort`, щоб UI не знав, де живе керування | пакет `packages/player` (один споживач) | engine у Shell, доступ remotes через `platform.player` |
| **0010 Redis Durability** | AOF everysec, noeviction, TTL на кожен кеш-ключ, знімки в Postgres, розділення Redis за ролями пізніше | повністю як принцип | вибір Redis vs Valkey (ліцензія Redis 8) — рішення власника | — | — |
| **0011 Prisma / PostgreSQL Schemas** | Prisma 7.10.1, multi-file schema, схема на модуль, `check-prisma-boundaries`, FK лише на `users.users` і `music.tracks`, UUIDv7, expand / contract | повністю як принцип | версії перевірено заново: Prisma 7.10.1 досі останній стабільний (dist-tag `latest` = 8.0 RC); PostgreSQL 19.0 уже вийшов — лишаємось на 18.x до перевірки | — | — |
| **0012 Dependency Cruiser** | oxlint + dependency-cruiser + pnpm strict + `exports` + `check-prisma-boundaries` | dependency-cruiser для файлових правил FE і BE; oxlint; `exports` | правила переписано під гексагон (шари L1–L8, модулі F / B, одиничність F6 / F8); фікстури-порушення, щоб довести роботу правил; заміна «pnpm strict» на npm linked-стратегію + `no-non-package-json` | правила D1–D3 (remotes) | — |
| **0014 Backups & DR** | WAL-G, PITR, RPO ≤ 5 хв, RTO ≤ 2 год, щомісячний тест відновлення, до production | повністю як принцип і NFR | вибір WAL-G vs pgBackRest — у Stage 14 (Deployment) | — | — |
| **0015 Production Music Provider** | статус «Відкрито», критерії дослідження, Spotify не базове рішення | статус і критерії; заборона припущень про дозвіл синхронного прослуховування | оформлено як окремий трек R у Roadmap з юридичною консультацією | — | — |
| **0019 Storybook Workspace** | окремий `apps/storybook`, споживає `ui` через exports, axe-смоук, D15 | окремий dev-застосунок; a11y кожної story; заборона імпорту Storybook у production | інтеграція з shadcn / Tailwind 4 і нашою CSP; interaction tests через `addon-vitest` або Playwright-смоук — вибір у Stage 3 | `allowBuilds: esbuild` (pnpm) | «як shell» / MF-ізоляція CSS |

### Інші ADR (для повноти)

| ADR | Оцінка |
|---|---|
| 0001 pnpm + Turborepo | ⛔ pnpm, catalog, `allowBuilds` — замінено npm Workspaces ([ADR-0002](decisions/0002-npm-workspaces.md)); ✅ Turborepo, монорепо, атомарні зміни контрактів; 🗑 пін Turborepo 2.11.10 (регресії закрито) |
| 0002 Module Federation + runtime manifest | ⛔ відхилено повністю |
| 0003 Remote Boundaries | ⛔ як механізм; ✅ як **продуктовий поділ доменів** (music + library, profile + friends + settings) — враховано в модулях нової реалізації |
| 0004 Platform API | ⛔ як механізм; ✅ ідея «єдині екземпляри сервісів створює один власник» → composition root |
| 0013 TypeScript 6 | ✅ підтверджено заново: Nest CLI 12.0.15 досі вимагає `~6.0.2`; TS 6.0.3 |
| 0016 Internal Package Builds | 🔄 спрощено: збирається лише `contracts` (Node-споживач); `ui` — лише вихідники; умова `@riftroom/source` — ✅ як ідея |
| 0017 CSS isolation `@scope` | 🗑 не потрібна без MF; знято обмеження мінімальних браузерів |
| 0018 MF spike results | 🗑 |

## 4. Що збережено

- **Server-authoritative синхронізація** кімнат з часом Redis, знімками й версіями — ядро продукту.
- **Модель Provider / Driver / Engine** і провайдер-незалежний `Track`, capabilities, `local-audio`.
- **Modular Monolith** на NestJS з Postgres-схемою на модуль, фасадами й подіями після коміту.
- **Opaque cookie-сесії**, Origin allowlist, Argon2id, RBAC + ресурсні політики в сервісному шарі, 404 для приватного.
- **Zod як єдине джерело транспортних контрактів**, snapshot JSON Schema.
- REST для запису, WS для доставки й ефемерних сигналів; одне з'єднання на вкладку; сервер приєднує до каналів.
- Надійність Redis, бекапи з PITR, expand / contract міграції, blue / green API на Docker Compose.
- Злиття модулів (Profiles → users, Messages → chat), відмова від універсального модуля реакцій.
- Правило «пакет / каталог з'являється разом із першим реальним споживачем».
- Культура ADR і поетапне затвердження власником.

## 5. Що відкинуто

- Micro-Frontends, Module Federation, Shell / Remotes, runtime manifest, `remote-kit`, `PlatformApi`, `RemoteDefinition`, `sharedVersionGuard`, CSS-ізоляція `@scope`, незалежні pipelines frontend-модулів.
- pnpm, `pnpm-workspace.yaml`, catalog, `allowBuilds`, lockfile v9.
- Пакети з одним споживачем: `player`, `realtime-client`, `api-client` (стали модулем / платформою `apps/web`).
- Стара палітра (`ink` + `emerald`), світла тема за замовчуванням поруч із темною, старі CSS-токени `--rr-*` як дизайн, набір старих компонентів як основа.
- Конкретні версії зі старого репозиторію без перевірки.

## 6. Що переосмислено

| Тема | Було | Стало |
|---|---|---|
| Організація шарів | layered (application / infrastructure / presentation, domain за потреби) | гексагон: порти споживача, адаптери, composition root, явні правила шарів |
| Одиничність плеєра й сокета | Platform API, який Shell передає Remotes | composition root створює їх поза React; CI-перевірка викликів фабрик |
| Frontend-структура | Shell + 4 Remotes | один застосунок, 10 модулів з явним ациклічним графом |
| Навігація | маршрути remotes, `patchRoutesOnNavigation` | URL — джерело правди для Stage Workspace |
| Guard кінця треку | загальна `version` | `playbackEpoch` + `queueItemId` |
| Конкурентність черги | `expectedVersion` (спільний з playback) | окремий `queueRevision` |
| Ротація сесійного токена | раз на 24 год | лише на значущих подіях; періодична — після MVP-α |
| Абсолютний термін сесії | 180 днів | пропозиція 90 днів |
| Захист від phantom dependencies | pnpm strict | npm 12 linked-стратегія (після спайку) + dependency-cruiser |
| Install-скрипти | `allowBuilds` | npm 12 `allowScripts` (default-deny) |
| Числові параметри синхронізації | константи в документації | гіпотези з планом вимірювання |
| Storybook | документація компонентів | також інструмент вибору дизайну (прототипи неону, стани Workspace) |

## 7. Що нового в новій реалізації

- **Dynamic Workspace** (Dock / Stage, три стани, правила переміщення, інваріанти) — у старій версії не існувало.
- **Нова візуальна система** Dark Minimalism + Neon Rift, `Rift` як компонент дизайн-системи, shadcn/ui.
- **Workspace як окремий модуль** без бізнес-логіки, контракт `DockableModuleDescriptor` і `placement`.
- **Активний контролер відтворення** і `PlaybackControlPort`: UI не знає, локальне відтворення чи кімнатне.
- Явний **MVP-α / публічний запуск** з урахуванням невибраного провайдера.
- Продуктові вимоги з ідентифікаторами (AUTH-*, CHAT-*, ROOM-*, WS-*…) і NFR з цільовими значеннями.
- Архітектурні фікстури-порушення, правила одиничності сервісів, захист від dependency confusion для npm.
- Сценарій «два клієнти + відключення host» як обов'язковий e2e.

## 8. Корисні відкриті питання зі старої версії, перенесені в нову реалізацію

| Питання зі старої версії | Де в новій документації |
|---|---|
| Відтворення в кількох вкладках / на кількох пристроях | [PRODUCT.md](PRODUCT.md) P-5, [ADR-0004](decisions/0004-playback-architecture.md) PB-2 |
| Кінець треку при невідомій тривалості | ADR-0004 PB-1 |
| Чи потрібна видимість `unlisted` для кімнат | PRODUCT P-2 |
| Формат `handle` | PRODUCT P-6 |
| Ліміти довжин полів | разом із модулями (Stage 6+) |
| Bearer-токени для мобільних клієнтів, transactional outbox | [ARCHITECTURE.md §14](ARCHITECTURE.md#14-свідомо-відкладено) |
