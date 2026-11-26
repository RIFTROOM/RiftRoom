<div align="center">

# RIFTROOM

**A space for music, connection, and listening together.**

**ONE SPACE. ENDLESS SOUND.**

Music · Conversations · Listening Rooms

[Vision](docs/PRODUCT.md) · [Design](docs/DESIGN.md) · [Architecture](docs/ARCHITECTURE.md) · [Roadmap](docs/ROADMAP.md) · [Contributing](CONTRIBUTING.md)

![Status](https://img.shields.io/badge/status-active%20development-00D5E9?style=flat-square&labelColor=08090B) ![Stack](https://img.shields.io/badge/React%20%2B%20TypeScript-000000?style=flat-square&labelColor=08090B) ![Architecture](https://img.shields.io/badge/modular%20monolith-14171A?style=flat-square&labelColor=08090B)

</div>

---

## The idea

RIFTROOM brings **music and conversation into one living workspace**. Discover tracks, talk without leaving the moment, and — as the product evolves — listen with friends in synchronized rooms.

The signature **Infinite Rift** is our visual identity: a dark, layered tear in reality with a restrained cyan glow. The workspace is built around **Chat**, **Music**, and an immersive **Stage**.

> **Development preview, not a public release.** Features mentioned as a vision below are not necessarily implemented yet.

## What is available today

| Area | Current state |
|:--|:--|
| **Design system** | Implemented: tokens, UI primitives, Storybook, accessible component stories |
| **Infinite Rift** | Implemented: WebGL scene with SVG fallback |
| **Web app** | Implemented: React application shell, routing, Workspace UI |
| **Dynamic Workspace** | Implemented: URL-driven Dock / Stage placement of demo Chat and Music surfaces |
| **Chat and Music** | Demo interfaces; no real messaging service or audio playback yet |
| **Auth, realtime, Listening Rooms** | Planned; not production features |

Development happens in **`mvp`**; reviewed work is synchronized into **`dev`**. **`main`** is the stable/release branch and is not a reflection of the latest MVP progress.

## The experience

**01 — The Stage.** A focused, near-black space that can reveal the Infinite Rift or expand the module you need.

**02 — The Dock.** Chat and Music stay close, move between compact and expanded placements, and obey one layout model.

**03 — Together.** Listening Rooms, shared queues, realtime presence and social features form the longer-term product vision.

## Technology

| Layer | Tools |
|:--|:--|
| Web | React, TypeScript, Vite, React Router |
| UI | Tailwind CSS, shadcn/ui, Radix, Storybook |
| 3D brand | Three.js, React Three Fiber, Drei |
| API foundation | NestJS |
| Contracts | Zod |
| Monorepo | npm Workspaces, Turborepo |
| Quality | Vitest, architecture rules, GitHub Actions |

Architecture: **modular monolith + ports and adapters**. Domain rules remain independent of React, routing, HTTP and infrastructure. The design system is a reusable presentation package, not an application layer.

## Monorepo

~~~text
apps/
  web/         React web app and Workspace modules
  api/         NestJS API foundation
  storybook/   UI components and visual states
packages/
  ui/          Design system and Infinite Rift
  contracts/   Shared validated contracts
  config/      Shared tooling configuration
docs/          Architecture, design, roadmap, ADRs
~~~

## Run locally

Requires the Node.js version from **`.nvmrc`** and npm version declared in **`package.json`**. Follow `.npmrc` install policies.

~~~bash
npm ci
npm run dev
~~~

By default, web is served at **http://localhost:5173**, API health at **http://localhost:3000/api/health**, and Storybook via:

~~~bash
npm run storybook
~~~

### Quality checks

~~~bash
npm run verify
npm run lint
npm run typecheck
npm run test
npm run build
npm run check:arch
~~~

## Explore the project

| Document | Purpose |
|:--|:--|
| [Product](docs/PRODUCT.md) | Vision and user experience |
| [MVP](docs/MVP.md) | Demo scope and acceptance criteria |
| [Design](docs/DESIGN.md) | Pure-black visual language, cyan signal, Dynamic Workspace |
| [Architecture](docs/ARCHITECTURE.md) | Boundaries, composition, ports and adapters |
| [Roadmap](docs/ROADMAP.md) | Incremental stage planning |
| [Workspace Domain](docs/implementation/WORKSPACE_DOMAIN.md) | Current URL-driven Workspace implementation |
| [Contribution guide](CONTRIBUTING.md) | Workflow and local checks |

## Project notes

This is a clean-room restart. The former implementation is retained separately in the **private** `RiftRoom-legacy` repository for historical reference only; its code, pnpm configuration and Module Federation setup are not copied into this project.

**No production music-provider integration or licenses are claimed.** Audio providers and launch requirements will be addressed before public release.

---

<div align="center">

**RIFTROOM** — made for the moments we share through sound.

</div>
