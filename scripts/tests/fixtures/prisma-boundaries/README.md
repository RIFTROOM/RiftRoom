# Fixtures for B6 (`scripts/check-prisma-boundaries.mjs`)

Static inputs of `scripts/tests/prisma-boundaries.test.mjs` — parsed, never compiled or run, outside every
workspace and tsconfig. File names say what each one proves: `allowed-*` must pass, `to-*` must be reported.

- `schema/` — a valid multi-file schema: `users` (User, UserProfile), `chat` (Message, enum MessageKind),
  `rooms` (no file: a schema of the datasource without models); `Message.fk_author` → `User` with the
  back-relation `User.fk_chat_messages` — a foreign key to a reference entity, never to be named in code.
- `schema-broken/` — every schema-file rule broken once, the cross-module relation rules included (name
  without `fk_`, `fk_` inside one module, a non-reference target or back-relation, a cascading delete).
- `src/` — a miniature `apps/api/src`, checked against `schema/` and against the real `apps/api/prisma/schema`.
  `to-real-fk-*` name the real foreign-key relations (`fk_user`, `fk_auth_*`) and are reported only against
  the real schema.
