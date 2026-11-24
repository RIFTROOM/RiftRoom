# Repository governance and required setup

## Verified bootstrap behavior

Stage 0 documentation has been merged into `dev` (PR #1); MVP-first development is now focused on `mvp`. Active CI jobs (Stage 1):
- `Repository`: `npm ci` with the strict install-script policy from `.npmrc`, then `npm run verify`.
- `Security`: npm audit for production and all dependencies, blocking high/critical advisories.
- `Lint`, `Typecheck`, `Unit Tests`, `Build`, `Architecture Checks`: `npm run lint|typecheck|test|build|check:arch` (Turborepo).

Browser E2E jobs are added with the first user-facing scenarios. Do not substitute `--if-present` or dummy green scripts for real checks. Actions are pinned to full commit SHAs.

## GitHub branch setup

- `main`: stable. Changes require a PR, passing CI, review of breaking changes and explicit merge approval.
- `mvp`: **temporary active integration branch** for the first working version. Feature/fix PRs target `mvp`.
- `dev`: integration after MVP completion. Move finished MVP into `dev` through an explicitly reviewed PR `mvp → dev`; then feature/fix PRs target `dev`.
- Avoid force pushes and branch deletion by convention. **No active technical protection is currently available** for this private repository on its present organization plan.
- Require up-to-date checks when merging into `main`; CI contexts are `Repository`, `Security`, `Lint`, `Typecheck`, `Unit Tests`, `Build`, `Architecture Checks`.
- Draft JSON under `.github/rulesets/` is **not activated** just by committing files. GitHub's Rules UI reports enforcement requires upgrading the organization to Team (or making the repository public). Do not describe `main`, `dev`, or `mvp` as protected.
- Accepted interim operational risk: manual PR-only discipline, green CI verified before every merge, no force-push, regular branch SHA checks, and backup through Git history. Revisit a paid plan before adding collaborators or public deployment.
- CI runs on push and PR for `main`, `dev`, and `mvp` (PR #2; quality jobs added in Stage 1). GitHub Actions is not a substitute for branch protection.

## Security / deployment

- Restrict GitHub Actions permissions to read unless an action needs broader scopes.
- Configure environment-scoped deployment secrets only after infrastructure and deployment pipelines exist.
- No working deployment pipeline is installed at Stage 0. Old repository deployment templates must not be reused.
- Enable secret scanning and push protection where available; use required reviews for production environment when supported.
- Audit Dependabot PRs; lockfile updates must pass CI. During MVP-first, Dependabot targets `mvp`; switch `target-branch` back to `dev` in the `mvp → dev` PR.
- Do not enable auto-merge or automatic production deployment by default.

## Fresh-start requirements

Legacy repo: https://github.com/RIFTROOM/RiftRoom-legacy (read-only reference).
New repo: https://github.com/RIFTROOM/RiftRoom (new source and Git history).
No MF runtime, remote loader, old shell/remotes, or pnpm workspace setup.
