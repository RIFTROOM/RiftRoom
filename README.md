# RIFTROOM

A social music platform for listening together, chat, playlists, friends, and Listening Rooms.

This repository is a **clean-room restart**. The former implementation and its Git history remain at [RiftRoom-legacy](https://github.com/RIFTROOM/RiftRoom-legacy). Do not copy legacy source code, Module Federation configuration, or pnpm files.

## Architecture direction

- One React + Vite web app, one NestJS API, modular monolith with hexagonal boundaries.
- npm workspaces, a single root lockfile, Turborepo when application packages are introduced.
- PostgreSQL, Redis, Socket.IO, Zod contracts, and a provider-independent audio engine.
- Dark minimalist interface featuring a neon rift, movable Chat and Music widgets.
- shadcn/ui + Tailwind CSS, Storybook and accessible components.

Stage 0 (product and architecture documentation) is in progress. **No product application code has been scaffolded yet.**

## Repository checks

```sh
npm ci
npm run verify
npm audit --omit=dev --audit-level=high
```

CI currently validates repository hygiene and dependency security. Build, lint, typecheck, unit and browser E2E jobs must be added as actual code/workspaces are introduced; they are **not** claimed to exist yet.

## Git workflow

- `main`: stable branch, merge by PR after successful checks.
- `dev`: integration branch, merge feature branches here.
- `feat/*`, `fix/*`, `docs/*`, `chore/*`: development branches.
- Conventional Commits; never copy old repo history. No automatic deployment to production.

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/REPOSITORY_GOVERNANCE.md](docs/REPOSITORY_GOVERNANCE.md).
