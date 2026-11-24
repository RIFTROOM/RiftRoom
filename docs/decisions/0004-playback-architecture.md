# ADR-0004: Архітектура відтворення — PlaybackEngine, PlaybackDriver, MusicProvider, RoomSync

- **Статус:** Запропоновано (Stage 0, очікує затвердження власником)
- **Дата:** 2026-11-24
- **Пов'язані:** [ARCHITECTURE.md §9–10](../ARCHITECTURE.md#9-real-time), [ADR-0003](0003-ui-architecture.md), [LEGACY_REVIEW.md](../LEGACY_REVIEW.md)

## Контекст

Відтворення — ядро RIFTROOM:

- музика не переривається при навігації й перенесенні віджетів;
- в одній вкладці існує **рівно один** аудіорушій;
- у Listening Room усі учасники чують ту саму позицію, а стан кімнати не залежить від браузера host-а;
- production-провайдер музики **не обрано**, а синхронізацію треба розробляти й тестувати вже зараз.

Попередня версія ([LEGACY_REVIEW.md](../LEGACY_REVIEW.md)) мала правильну ідею — server-authoritative синхронізація з часом Redis і триярусна модель Provider / Driver / Engine — але розміщувала engine у Shell і передавала його remotes через Platform API. У новій реалізації Shell/Remotes немає: engine — звичайний модуль `playback` єдиного frontend-застосунку.

## Рішення

### 1. Межі відповідальності

| Відповідальність | Де | Чому |
|---|---|---|
| Пошук, метадані, каталог, ліцензійні обмеження, секрети й токени провайдерів | **backend**, модуль `music`, порт `MusicProvider` | секрети не потрапляють у браузер; провайдер замінюється адаптером |
| Видача «як відтворити цей трек» (`PlaybackDescriptor`) з перевіркою прав | **backend**, `MusicFacade.resolvePlayback` | підписані / короткоживучі URL, перевірка доступу |
| Стан відтворення кімнати, час кімнати, черга, ролі, кінець треку | **backend**, модуль `rooms` (Redis + Postgres) | сервер — єдине джерело правди |
| Фізичне відтворення, буферизація, гучність | **frontend**, `playback`: `PlaybackDriver` | лише браузер може відтворювати |
| Один аудіорушій, локальна черга, машина станів | **frontend**, `playback`: `PlaybackEngine` | незалежність від UI |
| Узгодження локального відтворення зі знімками кімнати (годинник, спільний старт, дрейф) | **frontend**, `playback`: `SyncController` | працює поруч з engine і годинником; rooms лише постачає знімки й надсилає команди |
| Отримання знімків і відправка команд кімнати | **frontend**, `rooms`: `RoomSyncSource` | rooms володіє протоколом кімнати |

### 2. Моделі (у `@riftroom/contracts`)

```ts
// ілюстрація форм; остаточні схеми — у Stage 2 / Stage 8
Track            { id: TrackId; title; artists: Artist[]; album?; durationMs: number | null; artworkUrl?; sources: TrackSource[] }
TrackSource      { provider: ProviderId; externalId: string; metadata: Record<string, unknown> }   // провайдер-специфічне — лише тут
ProviderCapabilities {
  play: boolean; pause: boolean; seek: boolean;
  positionReadable: boolean; durationKnown: boolean; rateAdjustable: boolean;
  sync: 'precise' | 'coarse' | 'none';
  requiresUserAccount: boolean; backgroundPlayback: boolean;
}
PlaybackDescriptor {
  trackId: TrackId; provider: ProviderId;
  media: { kind: 'stream'; url: string; mimeType: string; expiresAt?: EpochMs }
       | { kind: 'embed'; embedRef: string };                // для майбутніх SDK/iframe-провайдерів
  capabilities: ProviderCapabilities;
}
RoomPlaybackSnapshot {
  roomId; version: number;                                     // монотонний, для впорядкування знімків
  trackId: TrackId | null; queueItemId: RoomQueueItemId | null;
  status: 'idle' | 'playing' | 'paused';
  positionMs: number;  anchorAtMs: EpochMs;                   // позиція на момент anchor (час кімнати)
  startAtMs: EpochMs | null;                                   // запланований спільний старт
  playbackEpoch: number;                                       // змінюється лише командами, що впливають на хронометраж
  queueRevision: number;                                       // окремо від version, для операцій з чергою
  controlledBy: UserId | null;
  roomNowMs: EpochMs;                                          // час кімнати на момент відправки
}
```

- Кімнати, плейлисти й чати посилаються **лише на `Track.id`**, а не на ідентифікатори провайдера.
- Семантика очікуваної позиції — одна функція, що **визначає контракт** і живе в `contracts` поруч зі схемою (єдиний виняток з правила «лише дані»: чиста функція без I/O, перевіряється спільними тест-векторами на обох сторонах):
  `expectedPositionMs(s, roomNowMs) = s.status === 'playing' ? s.positionMs + max(0, roomNowMs − max(s.anchorAtMs, s.startAtMs ?? s.anchorAtMs)) : s.positionMs`, обмежена `durationMs`.

### 3. Backend: `MusicProvider` (модуль `music`)

```ts
interface MusicProvider {
  readonly id: ProviderId;
  capabilities(): ProviderCapabilities;
  search(query: SearchQuery, ctx: ProviderContext): Promise<ProviderTrack[]>;
  getTracks(externalIds: string[], ctx: ProviderContext): Promise<ProviderTrack[]>;
  resolvePlayback(source: TrackSource, ctx: ProviderContext): Promise<PlaybackDescriptor['media']>;
}
```

- `ProviderRegistry` (application) тримає активні провайдери з конфігурації; `MusicFacade` імпортує треки провайдера в `music.tracks` / `music.track_sources` (upsert за `(provider, external_id)`).
- **`local-audio`** — тестовий провайдер:
  - лише файли з перевіреною ліцензією (CC0 / CC-BY) з файлом атрибуції в репозиторії або в bucket-і;
  - віддаються з підтримкою HTTP Range (dev — API або Vite proxy; staging/prod — S3-compatible через Nginx);
  - драйвер на `HTMLAudioElement`; справжні play / pause / seek / читання позиції → `sync: 'precise'`;
  - є повноцінним провайдером для MVP-α і e2e-тестів синхронізації.
- **Production-провайдер не обрано.** Жоден сервіс (Spotify, YouTube, Apple Music, Deezer, SoundCloud тощо) **не вважається** таким, що дозволяє синхронне групове прослуховування, доки окреме юридичне й технічне дослідження не підтвердить це. Критерії дослідження — розділ 10.

### 4. Frontend: `PlaybackDriver` і `DriverRegistry`

```ts
interface PlaybackDriver {
  readonly provider: ProviderId;
  load(media: PlaybackDescriptor['media'], opts: { positionMs: number }): Promise<void>;
  play(): Promise<void>;                // може відхилитись через autoplay-політику → подія 'blocked'
  pause(): void;
  seek(positionMs: number): void;
  getPositionMs(): number | null;       // null, якщо positionReadable = false
  setVolume(v: number): void;
  setRate?(rate: number): void;         // лише за rateAdjustable
  on(event: 'ready' | 'playing' | 'paused' | 'buffering' | 'ended' | 'error' | 'blocked', cb): Unsubscribe;
  unload(): void;
}
```

- `DriverRegistry` обирає драйвер за `descriptor.provider`. Драйвер створюється ліниво; **активний драйвер — один**.
- `HtmlAudioDriver` створює `HTMLAudioElement` **поза React-деревом** (власний елемент, не в компоненті MusicWidget). Правило F8 ([PROJECT_STRUCTURE.md](../PROJECT_STRUCTURE.md#33-модулі-frontend)).
- Новий провайдер = backend-адаптер `MusicProvider` + frontend-драйвер. Бізнес-логіка Music, Rooms, Playlists не змінюється.

### 5. Frontend: `PlaybackEngine`

- **Один екземпляр на вкладку**, створює composition root (`createPlaybackModule`) до рендеру React; повторне створення в dev кидає помилку (F6).
- Стан — `zustand/vanilla`-сховище; React читає його через селектори. Engine не залежить від React, маршрутизатора й положення MusicWidget.

**Машина станів відтворення:**

```
          load(track)                 ready
 idle ───────────────▶ loading ───────────────▶ ready
  ▲                      │ error                  │ play()
  │ unload/stop          ▼                        ▼
  └──────────────────  error   ◀─── error ───  playing ◀──── resume ────┐
                                                  │  ▲                    │
                                     waiting data │  │ data ready         │
                                                  ▼  │                    │
                                               buffering                paused
                                                  │                       ▲
                                   track end      ▼        pause()        │
                                               ended  ──────────────────▶ (next / stop)
                    autoplay заблоковано: playing → blocked (чекає жесту користувача)
```

- Engine приймає команди лише від **активного контролера**:
  - `LocalController` — власна черга користувача (MUS-3), next/prev, повтор;
  - `RoomController` — обгортка `SyncController` для кімнати.
- **Перемикання контролера** — явна дія користувача («Слухати разом» / «Вийти з кімнати»). Вхід у кімнату зберігає локальну чергу, вихід — пропонує повернутися до неї (UX вирішується в Stage 12 (Rooms)).
- UI (MusicWidget, музичний розділ, RoomSurface) викликає **`PlaybackControlPort`**, який маршрутизує дію в активний контролер. У кімнаті натискання «Пауза» в MusicWidget стає командою кімнати на сервер, а не локальною паузою. Так місце й вигляд віджета ніяк не впливають на логіку відтворення.

### 6. `SyncController` і `RoomSyncSource`

```ts
interface RoomSyncSource {                                   // реалізує модуль rooms
  snapshots: Subscribable<RoomPlaybackSnapshot>;
  sendCommand(cmd: RoomCommand): Promise<RoomCommandAck>;
  reportClientState?(s: { version: number; driftMs: number; buffering: boolean }): void;  // телеметрія
}
// playback.api.attachController('room', source) → повертає detach()
```

Алгоритм (`SyncController`, application-шар playback, чистий і тестований з fake clock і fake driver):

1. Отримати знімок. Якщо `version` ≤ вже застосованої — ігнорувати.
2. Якщо змінився трек — `resolveDescriptor` → `driver.load(media, { positionMs: expectedPosition })`.
3. Якщо `status = playing` і `startAtMs` у майбутньому за `ClockPort.now()` — запланувати `play()` на цей момент; якщо в минулому — `seek(expectedPosition)` і `play()`.
4. Цикл дрейфу (кожні ~1 с, гіпотеза): `drift = driver.getPositionMs() − expectedPositionMs(snapshot, clock.now())`.
   - `|drift|` > поріг для `capabilities.sync` → корекційний seek (з гістерезисом і лімітом корекцій за хвилину, щоб уникнути «заїкання»);
   - `rateAdjustable` і малий дрейф → підлаштування `playbackRate` (лише якщо заміри покажуть, що seek-корекція чутна).
5. `status = paused` → `pause()` і `seek(positionMs)` за потреби.
6. Телеметрія дрейфу (агрегована) → Sentry/метрики, щоб перевіряти NFR-SYNC.

**Вихідні гіпотези (не константи)** — перевіряються вимірюванням у Stage 12 (Rooms) і зберігаються в конфігурації:

| Параметр | Гіпотеза (зі старої версії) | Як перевіряємо |
|---|---|---|
| Запас спільного старту `startAt = now + lead` | 400 мс | p95 доставки знімка + p95 `load→ready` драйвера на цільових мережах |
| Поріг корекції `precise` | 250 мс | слухові тести + e2e-вимір розбіжності двох клієнтів |
| Поріг корекції `coarse` | 1000 мс | залежить від провайдера |
| Частота перевірки дрейфу | 1 с | вплив на CPU, точність |
| Heartbeat-знімок сервера | кожні 5 с | трафік vs швидкість самовідновлення |
| Grace-період host | 30–60 с | UX-тести reload / короткого розриву |
| Заміри годинника | 5–8 пінгів, повтор кожні 60 с і після reconnect | стабільність offset |
| Підлаштування `playbackRate` | ±3 % | чутність |

### 7. Сервер: стан кімнати і конкурентність

- **Час кімнати** — `TIME` Redis усередині Lua-скриптів; годинники API-інстансів на синхронізацію не впливають. Кожен інстанс вимірює свій зсув до часу Redis і відповідає на `time.ping` клієнта в часі кімнати. Клієнтський `ServerClock` бере семпл з мінімальним RTT (`offset = serverTime − (t0 + t1) / 2`).
- **Стан** — Redis-ключ кімнати, змінюється **лише атомарними Lua-скриптами**. Кожна прийнята команда: `version + 1` → повний знімок у `room:{id}` → планування кінця треку → write-behind знімка в Postgres (`rooms.rooms.playback_snapshot`, з debounce).
- **Конкурентність команд:**

| Команда | Семантика | Перевірка |
|---|---|---|
| `play`, `pause`, `seek` | last-writer-wins, атомарно | права за `control_policy` |
| `next`, `prev`, `setTrack` | лише якщо `expectedVersion` = поточній (інакше `VERSION_CONFLICT` + свіжий знімок) — захист від «подвійного skip» | права |
| `queue.add`, `queue.remove`, `queue.move` | за `expectedQueueRevision` (окремий лічильник, щоб операції з чергою не конфліктували з play/pause) | права за політикою черги |
| `transferHost`, `setRole`, `kick`, `ban` | лише host (або модератор платформи) | domain-політика |

- Rate limit команд — на кімнату й на користувача.
- **Кінець треку:** BullMQ delayed job `room:{id}:advance:{playbackEpoch}` на очікуваний кінець. Job перевіряє, що `playbackEpoch` і `queueItemId` не змінились (див. примітку до сценарію в розділі 8), і лише тоді переходить далі — ідемпотентно при кількох інстансах. Для треків із `durationKnown: false` — звіт `ended` від клієнта з правом керування з version-guard (відкрите питання, розділ 11).

### 8. Сценарій: два клієнти, host відключається

Учасники: **A** — host, **B** — listener. Політика керування: «host + co-hosts». B — co-host.

| t | Подія | Сервер | A | B |
|---|---|---|---|---|
| 0 | A створює кімнату, додає трек | `version 1`, `status idle` | бачить чергу | — |
| 1 | B приєднується (`room.join`) | перевіряє доступ, додає сокет у `room:{id}`, повертає знімок v1 + `roomNowMs` | — | калібрує годинник, показує «Слухати разом» |
| 2 | A натискає Play | Lua: `version 2`, `status playing`, `positionMs 0`, `startAtMs = now + lead`; broadcast знімка з `version 2`; delayed job на кінець треку | планує старт на `startAtMs` | планує старт на той самий `startAtMs` (у своєму перерахованому часі) |
| 3 | Старт | — | грає з 0 | грає з 0 (розбіжність ≈ похибка годинника + затримка драйвера) |
| 4 | Кожні ~5 с | heartbeat-знімок | дрейф-корекція за потреби | дрейф-корекція за потреби |
| 5 | **A закриває вкладку** | сокет A зникає; host позначено відсутнім; **стан відтворення не змінюється** — час рахує Redis, а не браузер A | — | продовжує грати без змін |
| 6 | Минає grace-період | host → B (co-host, найдавніший); `version 3`; подія `room.host.changed` | — | бачить себе host-ом, керування доступне |
| 7 | Трек закінчується | job перевіряє, що поточні `queueItemId` і `playbackEpoch` збігаються із запланованими (зміна host їх не змінює), і переходить до наступного треку; `version 4` | — | грає наступний трек |
| 8 | A повертається (reload) | `room.join` → поточний знімок | обчислює очікувану позицію, `load → seek → play` (після жесту, якщо браузер вимагає) | — |

Примітка до кроку 7: зміна host збільшує `version` знімка, але не змінює трек і хронометраж. Тому job кінця треку перевіряє **`playbackEpoch`** — лічильник, що змінюється лише командами, які впливають на хронометраж (`play`, `pause`, `seek`, зміна треку), — разом із `queueItemId`, а не загальний `version`. Це уточнення порівняно зі старою версією, де guard був за загальною версією і зміна host скасувала б перехід до наступного треку.

Якщо всі учасники вийшли — кімната ставиться на паузу на поточній позиції після короткої затримки і закривається за TTL (ROOM-11).

### 9. Відмови

| Сценарій | Поведінка |
|---|---|
| Рестарт API-інстансу | клієнти перепідключаються до іншого інстансу, повторюють join, отримують знімок; стан у Redis не змінюється |
| Рестарт Redis (AOF) | стан і jobs відновлюються з AOF |
| Втрата даних Redis | при cache miss знімок відновлюється з Postgres, кімната на паузі на останній позиції; live-слухачі відновлюються повторними join |
| Redis недоступний | команди кімнат → `UNAVAILABLE`; клієнти продовжують грати локально за останнім знімком і синхронізуються після відновлення |
| Клієнт довго у фоні | браузер може пригальмувати таймери; після повернення — перерахунок і seek. Вкладки, що відтворюють аудіо, зазвичай не підлягають жорсткому тротлінгу, але це **перевіряється** e2e-тестом |
| Autoplay заблоковано | engine → `blocked`, UI показує «Натисніть, щоб приєднатися до відтворення»; після жесту — seek до очікуваної позиції |

### 10. Дослідження production-провайдера (окремий ADR пізніше)

Для кожного кандидата оцінити й задокументувати з посиланнями на актуальні умови:

1. **Ліцензія та ToS:** чи дозволене синхронне групове прослуховування; комерційне використання; брендинг; фонове відтворення; географія.
2. **Вимоги до користувача:** обов'язковий акаунт / підписка.
3. **Capabilities:** seek, pause, читання позиції, точність, `playbackRate`, затримка старту, події.
4. **API:** пошук, метадані, rate limits, OAuth, політика deprecations.
5. **Технічні обмеження:** SDK / iframe, CSP-домени, мобільні браузери, autoplay.
6. **Вартість і ризик блокування.**

Можливий результат — кілька провайдерів одночасно: модель `Track.sources[]` і `DriverRegistry` це підтримують. До рішення production-функції прослуховування працюють лише з `local-audio`.

### 11. Відкриті питання

| # | Питання | Пропозиція |
|---|---|---|
| PB-1 | Кінець треку при `durationKnown: false` | звіт `ended` від клієнта з правом керування + version/queueItem guard |
| PB-2 | Кілька вкладок одного користувача з відтворенням | одна вкладка-плеєр (lease через сервер), інші — пульт; `BroadcastChannel` для швидкої координації |
| PB-3 | Чи дозволено listener-ам «локальну паузу» в кімнаті (тимчасово не слухати) | так, як локальний стан «приглушено / відстав», з кнопкою «Наздогнати» |
| PB-4 | Gapless / crossfade між треками | після MVP-α |
| PB-5 | Остаточні значення гіпотез розділу 6 | вимірювання в Stage 12 (Rooms) |

## Наслідки

- Late join і reconnect зводяться до «отримати знімок → обчислити позицію → load / seek / play».
- Кілька API-інстансів не розсинхронізують кімнату; host не є точкою відмови.
- Синхронізацію можна перевіряти автоматично (два браузерні контексти Playwright, `local-audio`) до вибору провайдера.
- Якість синхронізації обмежена capabilities обраного провайдера — це продуктовий ризик, не архітектурний.
- Redis стає критичною залежністю кімнат (AOF, noeviction, моніторинг, знімки в Postgres).

## Розглянуті альтернативи

| Альтернатива | Чому ні |
|---|---|
| Host-authoritative (браузер host-а розсилає стан) | ламається при виході host-а, вразливий до маніпуляцій |
| `Date.now()` API-інстансу як час кімнати | розбіжність годинників інстансів напряму стає розсинхроном |
| Postgres як живе сховище стану | латентність і навантаження записами |
| Плеєр усередині компонента MusicWidget | перемонтування зупиняє музику; кімнати залежали б від положення віджета |
| Алгоритм синхронізації в модулі rooms | rooms довелося б знати про драйвер і годинник; engine і sync мають жити разом |
| Модель треку з полями конкретного провайдера | блокує мультипровайдерність |
