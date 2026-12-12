/**
 * Architecture rules for RIFTROOM (docs/PROJECT_STRUCTURE.md §3).
 * Only rules whose code exists are enforced here; the status table is
 * docs/PROJECT_STRUCTURE.md §3.5.
 * Negative fixtures for these rules live in scripts/tests/fixtures and are run by
 * scripts/tests/architecture-rules.test.mjs.
 */
/**
 * F2 — allowed dependencies between frontend modules (docs/PROJECT_STRUCTURE.md §3.3), always through
 * the other module's public index.ts (F1). `workspace` is not listed: it has its own rule F7.
 */
const FE_MODULE_DEPS = {
  auth: [],
  playback: [],
  social: ['auth'],
  profile: ['auth', 'social'],
  music: ['auth', 'playback'],
  playlists: ['auth', 'music', 'playback', 'social'],
  chat: ['auth', 'social', 'music'],
  rooms: ['auth', 'playback', 'music', 'social'],
  notifications: ['auth'],
};
const FE_MODULES = ['workspace', ...Object.keys(FE_MODULE_DEPS)];

const feModuleAllowlist = Object.entries(FE_MODULE_DEPS).map(([module, allowed]) => ({
  name: `web-module-allowlist-${module}`,
  comment: `F2: modules/${module} may depend only on ${allowed.length ? allowed.join(', ') : 'no other module'} (through index.ts).`,
  severity: 'error',
  from: { path: `^apps/web/src/modules/${module}/` },
  to: { path: `^apps/web/src/modules/(?!(${[module, ...allowed].join('|')})/)[^/]+/` },
}));

/**
 * B3 — allowed dependencies between backend modules: the facade graph of docs/ARCHITECTURE.md §5.3 (acyclic),
 * always through the other module's public index.ts (B1). `notifications` consumes event types of social,
 * chat and rooms, and users for display.
 */
const BE_MODULE_DEPS = {
  auth: ['users'],
  users: [],
  social: ['users'],
  presence: ['social'],
  chat: ['social', 'users'],
  music: [],
  playlists: ['music', 'social'],
  rooms: ['music', 'social', 'users'],
  notifications: ['social', 'chat', 'rooms', 'users'],
};
const BE_MODULES = Object.keys(BE_MODULE_DEPS);

const beModuleAllowlist = Object.entries(BE_MODULE_DEPS).map(([module, allowed]) => ({
  name: `api-module-allowlist-${module}`,
  comment: `B3: modules/${module} may depend only on ${allowed.length ? allowed.join(', ') : 'no other module'} (through index.ts).`,
  severity: 'error',
  from: { path: `^apps/api/src/modules/${module}/` },
  to: { path: `^apps/api/src/modules/(?!(${[module, ...allowed].join('|')})/)[^/]+/` },
}));

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      comment: 'G7: no circular dependencies between files, modules or packages.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-non-package-json',
      comment: 'G8: every imported npm package must be declared in the package.json of its workspace.',
      severity: 'error',
      from: {},
      to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
    },
    {
      name: 'not-to-unresolvable',
      comment: 'Imports must resolve; a typo or a missing package is an error, not a silent pass.',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'no-module-federation',
      comment: 'ADR-0001: Module Federation / micro-frontends are rejected.',
      severity: 'error',
      from: {},
      to: { path: '(^|/)node_modules/(@module-federation/|webpack/container)' },
    },
    {
      name: 'packages-not-to-apps',
      comment: 'G1: shared packages never depend on applications.',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'api-not-to-frontend',
      comment: 'G2: the API never depends on the web app or frontend libraries.',
      severity: 'error',
      from: { path: '^apps/api/' },
      to: { path: ['^apps/web/', '^packages/ui/', '(^|/)node_modules/(react|react-dom|vite|@vitejs)/'] },
    },
    {
      name: 'web-not-to-backend',
      comment: 'G3: the web app never depends on the API or backend libraries.',
      severity: 'error',
      from: { path: '^apps/web/' },
      to: { path: ['^apps/api/', '(^|/)node_modules/(@nestjs|@prisma|ioredis|bullmq)/'] },
    },
    {
      name: 'contracts-only-zod',
      comment: 'G4: @riftroom/contracts depends on zod only.',
      severity: 'error',
      from: { path: '^packages/contracts/src/' },
      to: { dependencyTypes: ['npm', 'npm-dev', 'npm-peer', 'npm-optional'], pathNot: '(^|/)node_modules/zod/' },
    },
    {
      name: 'ui-not-to-apps-or-contracts',
      comment:
        'G5: @riftroom/ui is presentational only. It never imports applications, transport contracts or other @riftroom packages (ADR-0003 §4).',
      severity: 'error',
      from: { path: '^packages/ui/' },
      to: { path: ['^apps/', '^packages/(?!ui/)', '(^|/)node_modules/@riftroom/'] },
    },
    {
      name: 'ui-npm-allowlist',
      comment:
        'G5: @riftroom/ui source depends only on React, Radix primitives, Tailwind utilities, lucide, motion and the self-hosted font. Anything else needs an explicit decision here.',
      severity: 'error',
      from: { path: '^packages/ui/src/', pathNot: '\\.test\\.tsx?$' },
      to: {
        dependencyTypes: ['npm', 'npm-dev', 'npm-peer', 'npm-optional', 'npm-no-pkg', 'npm-unknown'],
        pathNot: `(^|/)node_modules/(${[
          'react',
          'react-dom',
          '@radix-ui/react-[a-z-]+',
          'class-variance-authority',
          'clsx',
          'tailwind-merge',
          'lucide-react',
          'motion',
        ].join('|')})/`,
      },
    },
    {
      name: 'ui-no-node-builtins',
      comment: 'G5: @riftroom/ui runs in the browser; Node built-ins are allowed in its tests only.',
      severity: 'error',
      from: { path: '^packages/ui/src/', pathNot: '\\.test\\.tsx?$' },
      to: { dependencyTypes: ['core'] },
    },
    {
      name: 'no-storybook-in-production',
      comment: 'G9: storybook, @storybook/* and apps/storybook are dev tooling; no production code imports them.',
      severity: 'error',
      from: { path: '^(apps/(web|api)|packages)/' },
      to: { path: ['^apps/storybook/', '(^|/)node_modules/(storybook|@storybook/[^/]+)/'] },
    },
    {
      name: 'domain-not-to-outer-layers',
      comment: 'L1: domain does not import application, infrastructure, presentation or inbound code.',
      severity: 'error',
      from: { path: '/domain/' },
      to: { path: '/(application|infrastructure|presentation|inbound)/' },
    },
    {
      name: 'domain-no-npm',
      comment: 'L2: domain is plain TypeScript; only type-only ids from @riftroom/contracts are allowed.',
      severity: 'error',
      from: { path: '/domain/' },
      to: { dependencyTypes: ['npm', 'npm-dev', 'npm-peer', 'npm-optional', 'core'], pathNot: '(^|/)packages/contracts/' },
    },
    {
      name: 'application-not-to-adapters',
      comment: 'L3: application depends on ports, never on concrete adapters or presentation.',
      severity: 'error',
      from: { path: '/application/' },
      to: { path: '/(infrastructure|presentation|inbound)/' },
    },
    {
      name: 'presentation-not-to-own-infrastructure',
      comment: 'L6: presentation / inbound reach adapters only through the composition root.',
      severity: 'error',
      from: { path: '^apps/(web|api)/src/modules/([^/]+)/(presentation|inbound)/' },
      to: { path: '^apps/(web|api)/src/modules/$2/infrastructure/' },
    },
    {
      name: 'modules-not-to-app',
      comment: 'F3a: dependencies flow from the composition root to modules, never back.',
      severity: 'error',
      from: { path: '^apps/web/src/modules/' },
      to: { path: '^apps/web/src/app/' },
    },
    {
      name: 'modules-not-to-platform',
      comment: 'F4: modules receive platform services through ports, they do not import platform/.',
      severity: 'error',
      from: { path: '^apps/web/src/modules/' },
      to: { path: '^apps/web/src/platform/' },
    },
    {
      name: 'platform-not-to-modules-or-app',
      comment: 'F5: the web platform layer knows nothing about business modules or the app shell.',
      severity: 'error',
      from: { path: '^apps/web/src/platform/' },
      to: { path: '^apps/web/src/(modules|app)/' },
    },
    {
      name: 'web-react-only-in-app-and-presentation',
      comment:
        "L8: React, React Router, TanStack Query and Zustand's React bindings belong to the app shell (app/**, main.tsx) and to modules' presentation/** (plus a module's public index). Domain, application, infrastructure, platform and shared stay framework-free; application uses zustand/vanilla.",
      severity: 'error',
      from: {
        path: '^apps/web/src/',
        pathNot: [
          '^apps/web/src/(app/|test/|main\\.tsx$|vite-env\\.d\\.ts$)',
          '^apps/web/src/modules/[^/]+/(presentation/|index\\.tsx?$)',
          '\\.test\\.tsx?$',
        ],
      },
      // zustand/vanilla resolves to zustand/vanilla.* or zustand/esm/vanilla.*; any other zustand entry is the React binding.
      to: { path: '(^|/)node_modules/(react|react-dom|react-router|@tanstack/react-query)/|(^|/)node_modules/zustand/(?!(esm/)?vanilla[.])' },
    },
    ...feModuleAllowlist,
    {
      name: 'web-unknown-module',
      comment: 'F2: a frontend module that is not in the allowlist table may not depend on other modules until the table (PROJECT_STRUCTURE §3.3) says so.',
      severity: 'error',
      from: { path: `^apps/web/src/modules/(?!(${FE_MODULES.join('|')})/)([^/]+)/` },
      to: { path: '^apps/web/src/modules/([^/]+)/', pathNot: '^apps/web/src/modules/$2/' },
    },
    {
      name: 'workspace-not-to-modules',
      comment: 'F7: the Workspace does not know Chat, Music or any other module; the composition root registers dockables.',
      severity: 'error',
      from: { path: '^apps/web/src/modules/workspace/' },
      to: { path: '^apps/web/src/modules/(?!workspace/)[^/]+/' },
    },
    {
      name: 'web-module-factory-only-from-composition',
      comment:
        'F3b: a module factory (<m>.module.ts) and its adapter index (infrastructure/index.ts) are wired only by app/composition and the module\'s own tests; everything else uses modules/<m>/index.ts.',
      severity: 'error',
      from: { path: '^apps/web/src/', pathNot: ['^apps/web/src/app/composition/', '^apps/web/src/modules/[^/]+/(tests/|.*\\.test\\.tsx?$)'] },
      to: { path: '^apps/web/src/modules/[^/]+/([^/]+\\.module|infrastructure/index)\\.tsx?$' },
    },
    {
      name: 'web-module-factory-only-own-tests',
      comment: "F3b: tests may reach only their own module's factory and adapters.",
      severity: 'error',
      from: { path: '^apps/web/src/modules/([^/]+)/(tests/|.*\\.test\\.tsx?$)' },
      to: { path: '^apps/web/src/modules/[^/]+/([^/]+\\.module|infrastructure/index)\\.tsx?$', pathNot: '^apps/web/src/modules/$1/' },
    },
    {
      name: 'web-demo-adapters-only-from-adapters-demo',
      comment:
        'F9a: demo adapters (modules/*/infrastructure/demo) are imported only by app/composition/adapters.demo.ts and port contract tests of their module.',
      severity: 'error',
      from: {
        path: '^apps/web/src/',
        pathNot: [
          '^apps/web/src/app/composition/adapters\\.demo\\.ts$',
          '^apps/web/src/modules/[^/]+/infrastructure/demo/',
          '^apps/web/src/modules/[^/]+/(tests/|.*\\.test\\.tsx?$)',
        ],
      },
      to: { path: '^apps/web/src/modules/[^/]+/infrastructure/demo/' },
    },
    {
      name: 'web-demo-adapters-not-to-app-or-network',
      comment: 'F9b: demo adapters never import the app shell or the network adapters (http, realtime) of any module.',
      severity: 'error',
      from: { path: '^apps/web/src/modules/[^/]+/infrastructure/demo/' },
      to: { path: '^apps/web/src/(app/|modules/[^/]+/infrastructure/(http|realtime)/)' },
    },
    {
      name: 'web-application-npm-allowlist',
      comment: 'L4: frontend application code uses no npm packages except zustand/vanilla and @riftroom/contracts.',
      severity: 'error',
      from: { path: '^apps/web/src/modules/[^/]+/application/', pathNot: '\\.test\\.tsx?$' },
      to: {
        dependencyTypes: ['npm', 'npm-dev', 'npm-peer', 'npm-optional', 'npm-no-pkg', 'npm-unknown', 'core'],
        pathNot: ['(^|/)node_modules/zustand/(esm/)?vanilla[.]', '(^|/)node_modules/@riftroom/contracts/', '(^|/)packages/contracts/'],
      },
    },
    {
      name: 'web-no-deep-module-imports',
      comment: 'F1: another module is reachable only through its public index.ts.',
      severity: 'error',
      from: { path: '^apps/web/src/modules/([^/]+)/' },
      to: { path: '^apps/web/src/modules/([^/]+)/', pathNot: ['^apps/web/src/modules/$1/', '^apps/web/src/modules/[^/]+/index\\.tsx?$'] },
    },
    {
      name: 'api-no-deep-module-imports',
      comment: 'B1: another backend module is reachable only through its public index.ts.',
      severity: 'error',
      from: { path: '^apps/api/src/modules/([^/]+)/' },
      to: { path: '^apps/api/src/modules/([^/]+)/', pathNot: ['^apps/api/src/modules/$1/', '^apps/api/src/modules/[^/]+/index\\.ts$'] },
    },
    {
      name: 'api-module-index-only-from-adapters',
      comment:
        "B2: another backend module's index.ts is imported only from infrastructure/** (adapters to its facade) and from <module>.module.ts (the Nest import); domain, inbound, tests and the rest go through the module's own ports.",
      severity: 'error',
      from: {
        path: '^apps/api/src/modules/([^/]+)/',
        pathNot: ['^apps/api/src/modules/[^/]+/(infrastructure|application)/', '^apps/api/src/modules/[^/]+/[^/]+\\.module\\.ts$'],
      },
      to: { path: '^apps/api/src/modules/[^/]+/index\\.ts$', pathNot: '^apps/api/src/modules/$1/' },
    },
    {
      name: 'api-module-index-in-application-types-only',
      comment: "B2: application/** may take only types (events) from another backend module's index.ts — `import type`.",
      severity: 'error',
      from: { path: '^apps/api/src/modules/([^/]+)/application/' },
      to: { path: '^apps/api/src/modules/[^/]+/index\\.ts$', pathNot: '^apps/api/src/modules/$1/', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'api-platform-not-to-modules',
      comment: 'B4: API platform and shared kernel know nothing about business modules.',
      severity: 'error',
      from: { path: '^apps/api/src/(platform|shared)/' },
      to: { path: '^apps/api/src/modules/' },
    },
    ...beModuleAllowlist,
    {
      name: 'api-unknown-module',
      comment: 'B3: a backend module that is not in the graph of ARCHITECTURE §5.3 may not depend on other modules until the graph (and BE_MODULE_DEPS) says so.',
      severity: 'error',
      from: { path: `^apps/api/src/modules/(?!(${BE_MODULES.join('|')})/)([^/]+)/` },
      to: { path: '^apps/api/src/modules/([^/]+)/', pathNot: '^apps/api/src/modules/$2/' },
    },
    {
      name: 'api-application-npm-allowlist',
      comment:
        'L5: backend application code (ports, use cases, facades) uses no npm package or Node built-in except @nestjs/common and @riftroom/contracts; which names of @nestjs/common (Injectable, Inject) — oxlint no-restricted-imports in apps/api/.oxlintrc.json.',
      severity: 'error',
      from: { path: '^apps/api/src/modules/[^/]+/application/', pathNot: '\\.test\\.ts$' },
      to: {
        dependencyTypes: ['npm', 'npm-dev', 'npm-peer', 'npm-optional', 'npm-no-pkg', 'npm-unknown', 'core'],
        pathNot: ['(^|/)node_modules/@nestjs/common/', '(^|/)node_modules/@riftroom/contracts/', '(^|/)packages/contracts/'],
      },
    },
    {
      name: 'api-prisma-only-in-database-or-infrastructure',
      comment:
        'B5: Prisma (CLI, client, driver adapter), the node-postgres driver, the transaction machinery (nestjs-cls, @nestjs-cls/*), the generated client and platform/database itself are used only by platform/database and modules/*/infrastructure. Application code uses the ORM-neutral UnitOfWork from shared/.',
      severity: 'error',
      from: { path: '^apps/api/src/', pathNot: '^apps/api/src/(platform/database|modules/[^/]+/infrastructure)/' },
      to: { path: ['(^|/)node_modules/(@prisma/[^/]+|prisma|pg|nestjs-cls|@nestjs-cls/[^/]+)/', '^apps/api/src/platform/database/'] },
    },
    {
      name: 'api-redis-client-only-in-platform-or-adapters',
      comment:
        'B7: the Redis client (ioredis), BullMQ and the Socket.IO server with its adapters (socket.io, socket.io-adapter, @socket.io/*: the Redis adapter, Stage 7.1) are used only by platform/** and by module adapters (modules/*/infrastructure, modules/*/inbound for job / gateway decorators) — never by domain, application, shared or start-up code.',
      severity: 'error',
      from: { path: '^apps/api/src/', pathNot: '^apps/api/src/(platform|modules/[^/]+/(infrastructure|inbound))/' },
      to: { path: '(^|/)node_modules/(ioredis|@ioredis/[^/]+|bullmq|socket\\.io|socket\\.io-adapter|@socket\\.io/[^/]+)/' },
    },
    {
      name: 'api-redis-module-only-from-redis-or-infrastructure',
      comment:
        'B7 (activation, Stage 5.4): platform/redis (RedisModule, RedisService) is imported only by platform/redis itself and modules/*/infrastructure — explicit activation, as with DatabaseModule (B5). The composition root, the health controller and other platform parts do not reach Redis.',
      severity: 'error',
      from: { path: '^apps/api/src/', pathNot: '^apps/api/src/(platform/redis|modules/[^/]+/infrastructure)/' },
      to: { path: '^apps/api/src/platform/redis/' },
    },
    {
      name: 'api-mailer-only-in-platform-mail',
      comment:
        'B8 (Stage 6.3): the SMTP client (nodemailer) is used only by platform/mail — one place owns the mail server settings, timeouts and the no-file / no-URL access policy.',
      severity: 'error',
      from: { path: '^apps/api/src/', pathNot: '^apps/api/src/platform/mail/' },
      to: { path: '(^|/)node_modules/nodemailer/' },
    },
    {
      name: 'api-mail-module-only-from-mail-or-infrastructure',
      comment:
        'B8 (activation, Stage 6.3): platform/mail (MailModule, MailTransport) is imported only by platform/mail itself and modules/*/infrastructure — explicit activation, as with DatabaseModule (B5) and RedisModule (B7). The composition root, inbound and application code do not reach the mail server.',
      severity: 'error',
      from: { path: '^apps/api/src/', pathNot: '^apps/api/src/(platform/mail|modules/[^/]+/infrastructure)/' },
      to: { path: '^apps/api/src/platform/mail/' },
    },
  ],
  options: {
    // The generated Prisma Client (prisma generate, gitignored) is Prisma's code, with its own internal
    // cycles: it stays in the graph, so imports *of* it are checked (B5), but its own imports are not followed.
    doNotFollow: { path: ['node_modules', '^apps/api/src/platform/database/generated/'] },
    // Only our own build output. A broad '(^|/)dist/' would also drop npm packages that
    // resolve into node_modules/<pkg>/dist and silently blind the npm rules (G8, G2, G3).
    exclude: { path: '^(apps|packages)/[^/]+/(dist|coverage|storybook-static|\\.turbo)/' },
    tsPreCompilationDeps: true,
    detectJSDocImports: false,
    combinedDependencies: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['@riftroom/source', 'import', 'types', 'default'],
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'],
    },
    reporterOptions: { text: { highlightFocused: true } },
  },
};
