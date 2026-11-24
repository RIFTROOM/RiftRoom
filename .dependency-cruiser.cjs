/**
 * Architecture rules for RIFTROOM (docs/PROJECT_STRUCTURE.md §3).
 * Only rules whose code exists are enforced here; the rest are listed in
 * docs/implementation/STAGE_1_SPIKE.md as "not yet implemented".
 * Negative fixtures for these rules live in scripts/tests/fixtures and are run by
 * scripts/tests/architecture-rules.test.mjs.
 */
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
      name: 'api-platform-not-to-modules',
      comment: 'B4: API platform and shared kernel know nothing about business modules.',
      severity: 'error',
      from: { path: '^apps/api/src/(platform|shared)/' },
      to: { path: '^apps/api/src/modules/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Only our own build output. A broad '(^|/)dist/' would also drop npm packages that
    // resolve into node_modules/<pkg>/dist and silently blind the npm rules (G8, G2, G3).
    exclude: { path: '^(apps|packages)/[^/]+/(dist|coverage|\\.turbo)/' },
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
