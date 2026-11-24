# Contributing to RIFTROOM

## Working agreement

1. Work in `feat/*`, `fix/*`, `docs/*`, or `chore/*` branches; target `dev` for PRs.
2. Use Conventional Commits, such as `docs: define room playback invariants`.
3. Never directly push to `main`; move `dev` into `main` via a separate reviewed PR.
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

A PR needs relevant successful CI and a human decision before merging. CI success is not UX/design approval.
