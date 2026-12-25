# Модуль Music — фундамент (Stage 4, PR D2)

> **Дата:** 2026-11-26 · **Гілка:** `feat/mvp-music-module` → `mvp` · ROADMAP 4.3 (Music) · PROJECT_STRUCTURE §2.1, §3.3 · ADR-0003, [ADR-0004](../decisions/0004-playback-architecture.md), [ADR-0006](../decisions/0006-stable-docking.md) · [MVP.md](../MVP.md) §4 · [CHAT_MODULE.md](CHAT_MODULE.md)
> **Статус:** Music — повноцінний frontend-модуль `apps/web/src/modules/music/` на **демо-адаптерах**. **Сесія відтворення демонстраційна: звуку немає**:
> - немає `HTMLAudioElement` і Web Audio;
> - немає стримінгу й справжніх треків;
> - play / pause — лише стан інтерфейсу.
>
> Справжній PlaybackEngine (модуль `playback`, Stage 8) не створювався. Stage 4 **не** завершено: Auth (4.6) і адаптивність за D-9 (4.7) лишаються. Stage 3 PR D не виконано.

> **Stage 8:** цей документ описує демо-режим, який лишився без змін. Справжній звук, каталог, черга й «Вподобане» в локальному opt-in — [PLAYBACK_MUSIC.md](PLAYBACK_MUSIC.md).

> **D-15, redesign 3/3:** Music у головній області — сторінка `MusicPage`, у контекстній панелі — компактний `NowPlaying`, на телефоні — `MusicMiniPlayer`; усі три читають одну playback session; ports, domain, application і `FakePlaybackEngine` не змінено — [CHAT_MUSIC_PAGES.md](CHAT_MUSIC_PAGES.md).

> **2026-12-25 (D-17):** `FakePlaybackEngine` і `now-playing` модуля видалено: демо йде тим самим `PlaybackEngine` із беззвучним драйвером. Опис нижче — історія модуля до редизайну — [MUSIC_REDESIGN.md](MUSIC_REDESIGN.md).

## 1. Що змінилося

Тимчасова реалізація Music з `app/` перенесена в модуль за шаблоном Chat (PR D1).

UI не змінився — ні візуально, ні функціонально:
- `MusicWidget` (`dock-shared`, `dock-full`, `stage`) і `MusicMiniPlayer` з `@riftroom/ui`;
- play / pause, «вподобане», прогрес, черга, тексти, маршрут `/music`.

| Було | Стало |
|---|---|
| `app/workspace/MusicSurface.tsx` (`MusicSurface` + `MusicMini`) | `modules/music/presentation/{MusicSurface,MusicMini}.tsx` (`git mv` + розділення) |
| `app/demo/fake-playback-engine.ts` (+ тест) | `modules/music/infrastructure/demo/fake-playback-engine.ts` — демо-реалізація `PlaybackSessionPort` |
| `app/demo/workspace-preview.ts` (трек і черга як DTO `@riftroom/ui`) | domain `Track` / `MusicQueue` + `infrastructure/demo/demo-tracks.ts` за `MusicApiPort` |
| `musicLabels` у `app/workspace/workspace-copy.ts` | `modules/music/presentation/copy.ts` |
| `AppDependencies.fakePlayback`, `.workspacePreview` | `AppDependencies.music: MusicModuleApi` |
| engine створював `createApp` | сесію створює набір адаптерів (`createDemoAdapters`), `createApp` звільняє її в `dispose()` |

Каталог `app/demo/` і файл `app/workspace/workspace-copy.ts` видалено.

## 2. Структура

```
apps/web/src/modules/music/
├─ index.ts                          типи, MusicProvider, loadMusicSurfaces (lazy)
├─ music.module.ts                   createMusicModule({ api, playback }) — лише composition root (F3b)
├─ domain/                           чистий TS: без React, Zustand, Router, Workspace, HTTP, аудіо
│  ├─ track.ts                       TrackId, Track, createTrack, trackProgress
│  ├─ queue.ts                       QueueItemId, QueueItem, MusicQueue, createQueue, currentItem, upNext
│  └─ result.ts                      Result / ok / fail
├─ application/
│  ├─ ports/music-api.port.ts        MusicApiPort
│  ├─ ports/playback-session.port.ts PlaybackSessionPort, PlaybackState
│  ├─ state/music-store.ts           MusicState (zustand/vanilla): черга, статус, «вподобане»
│  ├─ use-cases/music-use-cases.ts   loadMusic, readPlayback, subscribeToPlayback, togglePlayback, toggleLike, dispose
│  └─ music-api.ts                   MusicModuleApi — що бачать presentation і app
├─ infrastructure/demo/              createDemoMusicApi, createFakePlaybackEngine (лише demo-збірка, F9)
├─ presentation/                     MusicSurface, MusicMini, now-playing (хук + формат часу), MusicProvider, context, copy, surfaces (lazy-вхід)
└─ tests/                            domain, use cases, контракти обох портів + демо-адаптери
```

## 3. Domain

- **`TrackId`, `QueueItemId`** — branded-рядки, що валідуються на межі (`[A-Za-z0-9_-]{1,64}`).
- **`Track`** — `{ id, title, artists[], durationMs | null }`. Форма відповідає ADR-0004 §2: інші модулі посилаються на трек лише за `Track.id`; URL, провайдер і `sources` — пізніше.
- `createTrack` відхиляє:
  - невалідний id;
  - порожню назву;
  - трек без виконавців;
  - тривалість, що не є додатним цілим.
- **`trackProgress(track, positionMs)`** — частка 0–100, округлена й обмежена треком. Невідома тривалість або безглузда позиція дають 0, ніколи не здогадку.
- **`MusicQueue`** — `{ items: QueueItem[], currentIndex | null }`; `QueueItem = { id, track }`. Окремий id елемента потрібен, бо один трек може стояти в черзі кілька разів.
- **Інваріанти `createQueue`:**
  - id елементів валідні й унікальні;
  - порожня черга не має поточного елемента;
  - непорожня черга вказує на один зі своїх елементів.
- `currentItem` і `upNext` дають те, що грає зараз, і що далі.

DTO `@riftroom/ui` (`MusicTrackItem` з `durationLabel`) у domain не потрапляють. Перетворення й форматування часу (`168 000 ms → "2:48"`) — у presentation.

## 4. Application

### Порти

```ts
interface MusicApiPort {
  getQueue(): Promise<MusicQueue>;          // поточний трек — це currentItem(queue)
}

interface PlaybackSessionPort {
  readonly id: string;                      // стабільна ідентичність сесії
  getState(): PlaybackState;                // { status: 'paused' | 'playing'; positionMs }, стабільний знімок
  subscribe(listener: () => void): () => void;
  togglePlayback(): void;
}
```

**Рішення щодо меж:**

1. **Окремого `getTrack(id)` немає.** Поточному UI потрібна лише черга, а поточний трек — її `currentItem`. Метод без споживача суперечив би вимозі не додавати майбутніх методів. Він з'явиться з першою функцією, якій потрібен.
2. **«Вподобане» відокремлено від відтворення.** Це ставлення користувача до треку (бібліотека; ADR-0004 §1 відносить «Вподобане» до модуля `music`), а не стан аудіорушія. Тому `liked` живе в `MusicState`, а `PlaybackSessionPort` знає лише про play / pause і позицію. Поки порту бібліотеки немає, «вподобане» існує в пам'яті й переживає переміщення, але не перезавантаження.
3. **Сесія не має `dispose` у порту.** Її життєвий цикл належить тому, хто її створив (composition root). Модуль Music не може її знищити.
4. **У `PlaybackState` немає `trackId`.** Сесія демо не має годинника й «завантаженого» треку. Узгодження сесії з поточним елементом черги — справа PlaybackEngine (Stage 8).

### Стан

`MusicState` (`zustand/vanilla`, L4) містить `queue`, `queueStatus` і `liked`. **Відтворення сюди не копіюється:** єдине джерело правди — сесія (React читає її через `useSyncExternalStore`).

### Use cases

| Use case | Поведінка |
|---|---|
| `loadMusic()` | один запит; паралельні виклики ділять його; після помилки адаптера — `error` і порожня черга, наступний виклик запитує знову |
| `readPlayback()` / `subscribeToPlayback(listener)` | читання й підписка через порт; модуль запам'ятовує видані підписки |
| `togglePlayback()` | команда сесії |
| `toggleLike()` | «вподобане» поточного треку (нічого, поки черга порожня) |
| `dispose()` | звільняє всі видані підписки, відкидає пізні відповіді, ігнорує подальші команди; ідемпотентний |

Use cases не керують React-монтуванням і розміщенням Dock / Stage.

`createMusicModule({ api, playback })` створює сховище й use cases і одразу починає завантажувати чергу. Її викликає лише composition root, один раз на застосунок.

## 5. Infrastructure: демо-адаптери й контрактні тести

**Розподіл відповідальності:**

| Хто | Відповідає за |
|---|---|
| `FakePlaybackEngine` | демонстраційна сесія відтворення |
| `createDemoMusicApi` | демонстраційні метадані |
| модуль Music | оркестрація й application-стан |
| Workspace | лише розміщення поверхонь |

**`createFakePlaybackEngine()`** реалізує `PlaybackSessionPort`. Це **не** PlaybackEngine, не його заготовка і не «фальшивий engine під іншою назвою»: він нічого не відтворює, не має годинника, драйверів і машини станів ADR-0004 §5.

Він зберігає всі гарантії PR C:
- стабільний `id`;
- лічильники створень і disposal (`fakePlaybackEngineLifecycle`) та лічильник підписників;
- ідемпотентний `dispose()`, який звільняє всіх слухачів і ігнорує подальші команди та підписки;
- старт на паузі, позиція 2:48 треку «Midnight Echo» (6:21) — прогрес 44 %, як і раніше.

**`createDemoMusicApi()`** містить чотири демо-треки й чергу. Дані проходять `createTrack` і `createQueue`, а кожен виклик повертає копію (`structuredClone`).

**Контрактні тести** (той самий підхід, що в Chat; F9d):
- **`describeMusicApiContract`** перевіряє:
  - черга проходить інваріанти domain;
  - непорожня черга має поточний елемент;
  - повторні виклики відповідають однаково;
  - результати — копії.
- **`describePlaybackSessionContract`** перевіряє:
  - стабільну непорожню ідентичність;
  - `getState` — той самий об'єкт, доки нічого не змінилося (вимога `useSyncExternalStore`);
  - `togglePlayback` перемикає стан туди й назад без зсуву позиції;
  - сповіщаються всі підписники;
  - відписаний слухач нічого не отримує, а відписка ідемпотентна.

  Майбутній адаптер над PlaybackEngine проходить цей самий набір.

## 6. Інтеграція (composition root)

```
main.tsx ──▶ createApp(config, { adapters: createDemoAdapters() })
                 │  adapters.demo.ts ──▶ chat/infrastructure/demo, music/infrastructure/demo (F9a)
                 │     { chatApi, musicApi, playbackSession: createFakePlaybackEngine(), dispose }
                 ├─ createMusicModule({ api: musicApi, playback: playbackSession })   (типізовано, L7)
                 ├─ AppDependencies.music ──▶ MusicProvider   (AppProviders)
                 └─ dockables.tsx: Surface / Mini = lazy(loadMusicSurfaces)
```

- **`AppAdapters`** тепер `{ chatApi, musicApi, playbackSession, dispose }`. `createApp` бере набір у володіння.
- **`app.dispose()`** виконує по черзі:
  1. зупиняє модулі Workspace, Chat і Music;
  2. викликає `adapters.dispose()` — звільняє сесію відтворення;
  3. зупиняє роутер.

  Переміщення й повторні рендери не викликають `dispose` ніколи.
- **Workspace не імпортує Music (F7), Music не імпортує Workspace (F2)** — нова фікстура `modules/music/presentation/to-workspace.ts`. `MusicSurfaceProps` структурно збігаються з `DockableSurfaceProps`.
- **Lazy-завантаження:** обидва види Music — один чанк (`presentation/surfaces.ts`). Він вантажиться разом із `WorkspaceView` (`preloadDockableSurfaces`), тож водоспаду запитів (PR C) немає. У збірці: `WorkspaceView`, `ChatSurface`, `surfaces` — три паралельні динамічні чанки входу.
- Маршрути й `computeLayout` не змінювались. `data-playback-engine="<id>"` у DOM, як і раніше, доводить ідентичність сесії.

## 7. Гарантії ADR-0006

| Гарантія | Тест |
|---|---|
| play / pause, «вподобане», прогрес не скидаються при переміщеннях | `stable-docking.test.tsx`, `music.integration.test.tsx`, E2E «moves Music…» |
| Черга не дублюється; Music лише в одному місці | `music.integration.test.tsx`, E2E |
| Мініплеєр — за layout (немає, коли Music у Stage) | `music.integration.test.tsx`, E2E mobile |
| Чернетки Chat не губляться (Chat → Music → Chat) | `music.integration.test.tsx`, E2E |
| Back / Forward, швидкі переміщення | `music.integration.test.tsx`, `stable-docking.test.tsx` |
| Фокус, `aria-live`, прокрутка | без змін (`stable-docking.test.tsx`, E2E) |
| Engine створюється один раз і не знищується при переміщеннях | `stable-docking.test.tsx`, `music.integration.test.tsx` (лічильники) |
| Після unmount — 0 слухачів; після dispose застосунку engine звільнено і слухачів немає | `stable-docking.test.tsx`, `music.integration.test.tsx`, `create-app.test.ts` |

## 8. Перевірки

- **Unit (web): 231** (+59):
  - domain (`TrackId`, `Track`, прогрес, інваріанти черги, невалідні дані);
  - use cases (завантаження, повторне отримання, помилки адаптера, стан відтворення, «вподобане», підписки, dispose);
  - контракти обох портів на демо-адаптерах і життєвий цикл `FakePlaybackEngine`;
  - `create-app.test.ts`;
  - `app/music.integration.test.tsx`: `/`, `/music`, Stage → Dock, Chat → Music → Chat, Back / Forward, швидкі переміщення, reload, відсутність дублів.
- **E2E (Playwright): 15.** Оновлено два тести:
  - desktop: позиція (44), черга один раз, Chat → Music → Chat з тією самою сесією;
  - mobile: мініплеєр керує тією самою сесією, а Stage показує «Пауза».

  CI-режим — `--disable-gpu`.
- **Архітектура:** dependency-cruiser — 0 порушень; додано фікстуру F2 (Music → Workspace).

## 9. Обмеження

- **Звуку немає.** Сесія демонстраційна: без годинника (позиція стоїть), без перемикання треків, пошуку, бібліотеки й перемотування. Кнопки «Попередній» / «Наступний» / перемішування / повтор неактивні, як і раніше.
- «Вподобане» та стан відтворення — у пам'яті; не переживають перезавантаження.
- Демо-адаптери підключаються статично в `main.tsx` (див. [CHAT_MODULE.md §9](CHAT_MODULE.md#9-обмеження)).
- Залежність `music → playback` з таблиці F2 ще не використовується: модуля `playback` немає. Коли він з'явиться, `PlaybackSessionPort` реалізує адаптер над його PlaybackEngine, а F6 (один engine, створення лише в `playback.module.ts`) і F8 (аудіоелемент лише в драйверах) почнуть перевірятися на реальному коді.

## 10. Готовність до наступного PR

- Music ізольовано за двома портами:
  - HTTP-адаптер каталогу реалізує `MusicApiPort`;
  - адаптер над PlaybackEngine (Stage 8) реалізує `PlaybackSessionPort`.

  Обидва проходять наявні контрактні набори й підключаються в composition root без змін у domain, application і presentation.
- Обидва dockable-модулі (Chat, Music) тепер справжні модулі. Workspace бачить лише `DockableSurface`.
- PR D3 не розпочато; потрібен дозвіл власника.
