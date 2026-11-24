# Contributing to RIFTROOM

## Working agreement

1. During MVP-first development, branch from `mvp` and target `mvp` for PRs (`feat/mvp-*`, `fix/mvp-*`, `docs/*`, `chore/*`). After MVP acceptance, merge `mvp` into `dev` through a reviewed PR; future features and fixes then branch from and target `dev`.
2. Use Conventional Commits, such as `docs: define room playback invariants`.
3. Never directly push to `main`, `dev`, or `mvp`. Merge `mvp` → `dev` only after MVP acceptance; promote `dev` → `main` in a separate release PR. Do not merge automatically.
4. Do not push secrets, `.env` files, tokens, or credentials.
5. Use npm only. For reproducibility, commit changes to the single root `package-lock.json`.
6. Do not copy legacy implementation files. Legacy documentation is reference material only.
7. New modules must respect dependency direction: domain inward, adapters outward; cross-module integration through public APIs.
8. Add or adjust automated tests when code and behavior are introduced.

## Local setup

Requires Node.js 26.13.1 (`.nvmrc`) and npm 12.2.x (`packageManager`; Node 26 bundles npm 11, so install npm 12 inside your Node version manager).

```sh
npm ci
npm run dev
```

Before opening a PR, run the same checks as CI:

```sh
npm run lint && npm run typecheck && npm run test && npm run build && npm run check:arch && npm run verify
```

Dependency install scripts are blocked unless recorded in `allowScripts` (`npm install-scripts approve|deny <pkg>`); with `strict-allow-scripts=true` an unreviewed script fails the install. Never bypass it with `--dangerously-allow-all-scripts`. Do not use fake passing jobs or empty placeholder scripts to represent unimplemented checks.

## Reviews

Branch rules are not technically enforced on this private repository under the current GitHub plan; PR-only work is a documented team convention. A PR needs relevant successful CI and a human decision before merging. CI success is not UX/design approval.
