# ADR-0005: npm 12 — linked install strategy і строга політика install-скриптів

- **Статус:** Прийнято разом зі злиттям PR #4 (Stage 1). Якщо власник не схвалює `linked` і строгі install-скрипти, PR не зливається, а статус повертається до «Запропоновано»
- **Дата:** 2026-11-24
- **Пов'язані:** [ADR-0002](0002-npm-workspaces.md) (§3–5), [STAGE_1_SPIKE.md](../implementation/STAGE_1_SPIKE.md)

## Контекст

ADR-0002 залишив відкритим вибір стратегії встановлення npm (`linked` чи `hoisted`) і практичну поведінку `allowScripts`, доки їх не перевірить спайк Stage 1. Спайк виконано на реальному monorepo (web на React + Vite, api на NestJS, спільні `contracts` і `config`).

## Рішення

1. `.npmrc`: `install-strategy=linked`, `strict-allow-scripts=true`, `engine-strict=true`, `allow-git=none`, `allow-remote=none`.
2. Рішення про install-скрипти залежностей фіксуються в `allowScripts` кореневого `package.json` через `npm install-scripts approve|deny` і проходять review. Зараз: `{ "fsevents": false }`.
3. CI встановлює залежності через `npm ci` зі строгим `.npmrc` (не `--ignore-scripts`, бо він ховає сигнал політики).
4. Правило dependency-cruiser G8 (`no-non-package-json`) лишається обов'язковим незалежно від стратегії.
5. Fallback — `hoisted` + G8, без зміни lockfile (перевірено: lockfile однаковий для обох стратегій).

Не змінює ADR-0002, а закриває його відкрите питання.

## Наслідки

- Неоголошена залежність падає вже на `tsc` / Vite / depcruise, а не на production.
- Новий пакет з install-скриптом зупиняє `npm install` / `npm ci`, доки рішення не зафіксоване.
- Інструменти наступних етапів (Prisma, Storybook, Playwright) ще не перевірені з linked-стратегією — перевірка входить у відповідні етапи.
- Висновки не означають еквівалентності гарантій безпеки з pnpm.

## Розглянуті альтернативи

| Альтернатива | Чому ні |
|---|---|
| `hoisted` як основна стратегія | phantom-імпорт проходить tsc і Vite (S5b); ізоляція лише статична — лишається fallback-ом |
| `npm ci --ignore-scripts` у CI | не показує неперевірені install-скрипти (S6d) |
| Без `strict-allow-scripts` | неперевірений скрипт лише попереджає, і попередження легко пропустити |
