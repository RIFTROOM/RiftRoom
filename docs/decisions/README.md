# Architecture Decision Records

Кожне суттєве архітектурне рішення RIFTROOM записується як ADR: контекст → рішення → наслідки → розглянуті альтернативи.

- Прийнятий ADR не редагується по суті. Щоб змінити рішення, пишеться новий ADR зі статусом «Замінює ADR-XXXX», а старому ставиться «Замінено».
- Нумерація нової реалізації починається з `0001` і **не продовжує** нумерацію попередньої версії ([LEGACY_REVIEW.md](../LEGACY_REVIEW.md) містить оцінку старих ADR).

Статуси: **Запропоновано** · **Прийнято** · **Відкрито** (питання досліджується) · **Замінено** · **Відхилено**.

| # | Рішення | Статус |
|---|---|---|
| [0001](0001-architecture.md) | Modular Monolith + Hexagonal Architecture, один frontend без Module Federation | Запропоновано |
| [0002](0002-npm-workspaces.md) | Monorepo на npm Workspaces + Turborepo | Запропоновано |
| [0003](0003-ui-architecture.md) | Архітектура UI: Workspace, відокремлення UI від domain, shadcn/ui, Storybook, стан | Запропоновано |
| [0004](0004-playback-architecture.md) | Відтворення: PlaybackEngine, PlaybackDriver, MusicProvider, RoomSync | Запропоновано |
| [0005](0005-npm-install-strategy.md) | npm 12: linked install strategy і строга політика install-скриптів | Прийнято (зі злиттям PR #4) |
| [0006](0006-stable-docking.md) | Stable docking: стан поза React замість portal host; без анімації переходу до D-8 | Запропоновано (Stage 4 PR C) |

Заплановані ADR (з'являться на відповідних етапах [ROADMAP.md](../ROADMAP.md)):

| # | Тема | Етап |
|---|---|---|
| — | Production-провайдер музики | трек R |
| — | Вибір неону, шрифтів і фону (може бути оформлено в DESIGN.md без ADR) | Stage 3 |

Шаблон:

```md
# ADR-XXXX: Назва

- **Статус:** Запропоновано
- **Дата:** YYYY-MM-DD
- **Пов'язані:** …

## Контекст
## Рішення
## Наслідки
## Розглянуті альтернативи
```
