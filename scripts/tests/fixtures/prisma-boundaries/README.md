# Fixtures for B6 (`scripts/check-prisma-boundaries.mjs`)

Static inputs of `scripts/tests/prisma-boundaries.test.mjs` — parsed, never compiled or run, outside every
workspace and tsconfig. File names say what each one proves: `allowed-*` must pass, `to-*` must be reported.

- `schema/` — a valid multi-file schema: `users` (User, UserProfile), `chat` (Message, enum MessageKind),
  `rooms` (no file: a schema of the datasource without models).
- `schema-broken/` — every schema-file rule broken once.
- `src/` — a miniature `apps/api/src`, checked against `schema/` and against the real `apps/api/prisma/schema`.
