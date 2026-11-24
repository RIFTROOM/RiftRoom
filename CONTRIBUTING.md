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

```sh
npm ci
npm run verify
```

Application build/test commands will be added when the corresponding applications are created. Do not use fake passing jobs or empty placeholder scripts to represent unimplemented checks.

## Reviews

Branch rules are not technically enforced on this private repository under the current GitHub plan; PR-only work is a documented team convention. A PR needs relevant successful CI and a human decision before merging. CI success is not UX/design approval.
