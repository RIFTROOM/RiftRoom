# Repository governance and required setup

## Verified bootstrap behavior

This clean repository starts at Stage 0 (documentation first). The two active CI jobs are:
- `Repository`: `npm ci --ignore-scripts` and `npm run verify`.
- `Security`: npm audit for production and all dependencies, blocking high/critical advisories.

Once the React app, NestJS API and workspaces are implemented, extend required CI with **actual** build, typecheck, lint, unit, architecture, API integration and browser E2E jobs. Do not substitute `--if-present` or dummy green scripts for real checks.

## GitHub branch setup

- `main`: stable. Changes require a PR, passing CI, review of breaking changes and explicit merge approval.
- `dev`: integration. Feature branches target `dev`.
- Disable force pushes and branch deletion.
- Require up-to-date checks when merging into `main`; CI contexts are `Repository` and `Security`.
- Configure default branch and branch rules in **Settings → Rules → Rulesets**. Draft rule files live in `.github/rulesets/` but are not activated just by committing JSON files.
- Check organization plan limitations for private-repository rulesets and GitHub Environments approvals.

## Security / deployment

- Restrict GitHub Actions permissions to read unless an action needs broader scopes.
- Configure environment-scoped deployment secrets only after infrastructure and deployment pipelines exist.
- No working deployment pipeline is installed at Stage 0. Old repository deployment templates must not be reused.
- Enable secret scanning and push protection where available; use required reviews for production environment when supported.
- Audit Dependabot PRs; lockfile updates must pass CI.
- Do not enable auto-merge or automatic production deployment by default.

## Fresh-start requirements

Legacy repo: https://github.com/RIFTROOM/RiftRoom-legacy (read-only reference).
New repo: https://github.com/RIFTROOM/RiftRoom (new source and Git history).
No MF runtime, remote loader, old shell/remotes, or pnpm workspace setup.
