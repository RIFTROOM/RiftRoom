# ADR-0003: Архітектура UI — Workspace, відокремлення UI від domain, shadcn/ui, Storybook, стан

- **Статус:** Запропоновано (Stage 0, очікує затвердження власником)
- **Дата:** 2026-11-24
- **Пов'язані:** [DESIGN.md](../DESIGN.md), [ARCHITECTURE.md §4](../ARCHITECTURE.md#4-frontend), [ADR-0001](0001-architecture.md), [ADR-0004](0004-playback-architecture.md)

## Контекст

- Dynamic Workspace переміщує модулі (Chat, Music) між лівою колонкою (Dock) і головною областю (Stage). Переміщення не повинно перезапускати музику, створювати другий плеєр чи сокет, дублювати модулі або губити стан чату.
- Дизайн будується з нуля на shadcn/ui + Tailwind CSS + Radix, з власними токенами й Storybook.
- React-компоненти мають бути адаптерами представлення, а не місцем бізнес-логіки.

## Рішення

### 1. Workspace: стан окремо від Music і Chat

**Workspace — окремий frontend-модуль, який не знає про музику й повідомлення.**

- **Domain:** `computeLayout(activeSurface, dockables) → { stage, dock[] }`. Dock = усі dockable-модулі мінус той, що в Stage. Інваріант «модуль не може бути у двох місцях» гарантований **побудовою**, а не перевірками.
- **Джерело правди для Stage — URL** (`/`, `/chat/:conversationId`, `/music/*`, `/rooms/:slug`, `/profile/:handle`, `/settings/*`). Наслідки: deep links, кнопка «Назад» відновлює компонування, перезавантаження відновлює стан, немає двох джерел правди (store + router).
- **Application:** use cases `openInStage(id)`, `returnToDock(id)`, `currentLayout()`; порти `SurfaceNavigatorPort` (реалізація — React Router) і `LayoutPreferencesPort` (несекретні налаштування в `localStorage`: пропорції, «бачив підказку»).
- **Контракт модуль ↔ Workspace** — дескриптор, який реєструє composition root:

```ts
interface DockableModuleDescriptor {
  id: DockableModuleId;                       // 'chat' | 'music'
  dockOrder: number;                          // Chat = 0 (зверху), Music = 1
  title: string;
  stagePath(): string;                        // напр. chat повертає `/chat/${activeConversationId ?? ''}`
  Surface: ComponentType<{ placement: 'dock-shared' | 'dock-full' | 'stage' }>;
}
```

  - Workspace передає модулю лише `placement`. Модуль сам вирішує, що показати (див. [DESIGN.md §5.2](../DESIGN.md#52-представлення-віджета)).
  - Модулі не імпортують workspace і не знають про інші dockable-модулі (правило F7 — навпаки: workspace не імпортує модулі).
  - `stagePath()` — єдиний спосіб модуля вплинути на навігацію при переїзді (наприклад, відкрити активну розмову).

### 2. Збереження стану при переміщенні

Переміщення віджета змінює його батьківський елемент у React-дереві, тому без додаткових заходів компонент перемонтовується. Рішення у два рівні:

1. **Базовий інваріант (обов'язковий): стан, що має пережити переїзд, живе поза компонентами.**
   - відтворення — у `PlaybackEngine` (створений composition root поза React);
   - з'єднання — у `RealtimeClient` (так само);
   - активна розмова, чернетки повідомлень, вибраний розділ музики — у `zustand/vanilla`-сховищах модулів (application-шар);
   - серверні дані — у кеші TanStack Query (не зникає при перемонтуванні).
   Тому перемонтування **дешеве й безпечне**: компонент відновлюється зі сховищ.
2. **Стабільні екземпляри (покращення, рішення після спайку в Stage 4):** кожен dockable-модуль рендериться один раз у «портал-хості», а слот Dock/Stage лише вказує, куди перенести DOM-вузол (патерн reverse portal). Переваги: зберігаються позиція прокрутки, фокус, стан полів без додаткового коду, плавніший shared-element перехід. Ризики: складніші a11y-дерево й фокус, нетиповий патерн. Обирається, лише якщо спайк покаже помітну різницю для UX.

**Аудіоелемент ніколи не живе в компоненті** — його створює драйвер ([ADR-0004](0004-playback-architecture.md)). Навіть повне перемонтування всього React-дерева не зупиняє музику.

### 3. Анімація компонування

- Shared-element перехід Dock ↔ Stage. Кандидати: **View Transitions API** (нативно, без бібліотек; потрібна перевірка підтримки цільових браузерів і поведінки з React) і **FLIP** через `motion` (бібліотека). Вибір — у дизайн-спайку Stage 4 разом із пунктом 2.
- Обов'язково: `prefers-reduced-motion` → миттєва зміна; анімація не блокує взаємодію; фокус переноситься після завершення.

### 4. Відокремлення UI від domain

| Рівень | Що містить | Що заборонено |
|---|---|---|
| `@riftroom/ui` | токени, примітиви (на основі shadcn/ui), брендові компоненти (`Rift`, `WorkspaceFrame`, `NowPlaying`, `TrackRow`, `MessageBubble`…) — **лише презентаційні**, з даними через props | імпорт `contracts`, модулів, мережі, сховищ стану; доменні поняття в API компонентів (`TrackRow` приймає `title`, `artists`, `durationLabel`, а не `Track` з `contracts`) |
| `modules/*/presentation` | композиція компонентів `ui` + хуки, що викликають use cases модуля й читають його сховища | бізнес-правила (вони в domain/application), прямі HTTP/WS-виклики |
| `modules/*/application` | use cases, стан застосунку | React, JSX |
| `modules/*/domain` | правила | усе, крім чистого TS |

`WorkspaceFrame` у `ui` — суто візуальний каркас (Dock + Stage, слоти, анімаційні хуки, розлом у порожньому Stage). Бізнес-модуль workspace вирішує, **що** в слотах; `ui` — **як** це виглядає. Тому всі стани Workspace можна показати в Storybook на плейсхолдерах.

### 5. shadcn/ui

- shadcn/ui — **не залежність, а код**, який CLI копіює в репозиторій. Компоненти генеруються в `packages/ui/src/primitives/` (конфіг `packages/ui/components.json`) і стають нашим кодом: стилізуються токенами RIFTROOM, тестуються, документуються.
- Tailwind CSS 4 (CSS-first конфігурація, `@theme`), семантичні токени відображаються на CSS-змінні, які очікують компоненти shadcn (`--background`, `--primary`, `--ring`…), плюс власні `--rift-*`.
- Radix — через пакет `radix-ui` (Dialog, Popover, DropdownMenu, Tooltip, Slider, ScrollArea, Tabs…).
- **Оновлення:** CLI shadcn не оновлює вже скопійовані компоненти автоматично. Оновлення — свідома задача з diff і візуальною перевіркою в Storybook.
- Стандартна палітра Tailwind (`bg-emerald-500` тощо) у застосунку **вимкнена**: лише семантичні токени. Це не дає неону «розповзтися».
- Шрифти — self-hosted через `@fontsource*` (CSP без зовнішніх доменів).

### 6. Storybook

- Окремий workspace **`apps/storybook`** (`@riftroom/storybook`), лише dev-інструмент. Причина окремого застосунку: stories не потрапляють у Tailwind-скан і бандл `ui`, Storybook-залежності не стають залежностями бібліотеки.
- Споживає `@riftroom/ui` через публічні `exports` (як web) і той самий Tailwind-пайплайн.
- Обов'язково в stories: токени й контраст, усі стани кожного компонента, три стани Workspace на плейсхолдерах, Auth-екрани, `Rift` у всіх варіантах і з `prefers-reduced-motion`.
- Перевірки: `@storybook/addon-a11y` (axe) для кожної story; interaction tests — через `@storybook/addon-vitest` (Vitest browser mode, Playwright) або Playwright-смоук по `index.json` збірки — вибір у Stage 3 з урахуванням часу CI.
- Production-код не імпортує `storybook`, `@storybook/*` і `apps/storybook` (G9).
- Stories для presentation-компонентів модулів `apps/web` — **поза MVP-α**: модулі тестуються RTL і Playwright. Якщо знадобляться — окремим рішенням (Storybook отримає доступ до `apps/web/src/**/presentation/components/**` лише для чисто презентаційних компонентів).

### 7. State management

| Вид стану | Інструмент | Де живе | Правило |
|---|---|---|---|
| Серверний | TanStack Query | presentation-хуки модуля; query keys — константи модуля | `queryFn` викликає use case / порт, а не `fetch` |
| Realtime-оновлення серверних даних | TanStack Query cache через порт (`ConversationTimelinePort`) | infrastructure модуля | use case вирішує, як злити подію; адаптер лише пише в кеш |
| Довгоживучий клієнтський | `zustand/vanilla` | application модуля, створює composition root | одне сховище на модуль (за потреби — кілька маленьких), без глобального стору |
| URL | React Router (data mode) | `app/router` | Stage Workspace, активна розмова/кімната |
| Локальний UI | `useState` / `useReducer` | компонент | не виносимо без причини |
| Форми | нативні форми + Zod-схеми з `contracts` для валідації; бібліотека форм (наприклад, React Hook Form) — лише якщо форми стануть складними | presentation | — |

Заборонено: зберігати секрети чи токени в будь-якому клієнтському сховищі; дублювати серверні дані в Zustand «про всяк випадок».

### 8. Маршрутизація

- React Router у data mode; розділи (music, rooms, profile, settings) — lazy-маршрути (code splitting без Module Federation).
- Маршрути — тонкі адаптери: читають параметри й передають їх модулю/Workspace.

## Наслідки

- Переміщення віджетів не може зупинити музику чи створити друге з'єднання — це гарантує структура, а не обережність розробника.
- Компонування тестується unit-тестами (`computeLayout`, use cases з in-memory навігатором) і e2e (три стани, клавіатура, «Назад»).
- Дизайн-систему можна розвивати й перевіряти в Storybook незалежно від бекенду.
- Ціна: модулі мусять свідомо виносити «переживаючий» стан у сховища; код shadcn — наша відповідальність на підтримку.

## Розглянуті альтернативи

| Альтернатива | Чому ні |
|---|---|
| Стан Workspace у Zustand як джерело правди, URL — похідний | два джерела правди; складніша синхронізація з «Назад»/deep links |
| Workspace знає модулі й рендерить їх напряму | порушує межі; додавання нового dockable-модуля вимагало б змін у workspace |
| Один глобальний Zustand-стор | зв'язує модулі між собою; складно тестувати |
| Redux Toolkit | більше церемоній; TanStack Query + невеликі сховища покривають потреби |
| Компонентна бібліотека як npm-залежність (MUI, Chakra, Mantine) | важче досягти власної візуальної мови; shadcn дає контроль над кодом |
| Storybook усередині `packages/ui` | stories потрапляють у Tailwind-скан і залежності бібліотеки |
| Плеєр як компонент `<audio>` у MusicWidget | перемонтування зупиняє музику |
