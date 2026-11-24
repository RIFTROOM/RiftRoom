// Workspace consistency checks that npm itself does not enforce (ADR-0002, rules G10 and "one version per shared dependency").
// Usage: node scripts/check-workspace-deps.mjs [rootDir]
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEPENDENCY_FIELDS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

function workspaceDirs(rootDir, patterns) {
  const dirs = [];
  for (const pattern of patterns) {
    if (!pattern.endsWith('/*')) {
      dirs.push(pattern);
      continue;
    }
    const parent = join(rootDir, pattern.slice(0, -2));
    if (!existsSync(parent)) continue;
    for (const entry of readdirSync(parent, { withFileTypes: true })) {
      if (entry.isDirectory() && existsSync(join(parent, entry.name, 'package.json'))) {
        dirs.push(`${pattern.slice(0, -2)}/${entry.name}`);
      }
    }
  }
  return dirs.sort();
}

/** Returns a list of human-readable problems; an empty list means the workspace graph is consistent. */
export function checkWorkspaces(rootDir) {
  const problems = [];
  const rootPkg = readJson(join(rootDir, 'package.json'));
  const lock = readJson(join(rootDir, 'package-lock.json'));
  const dirs = workspaceDirs(rootDir, rootPkg.workspaces ?? []);
  const workspaces = new Map(dirs.map((dir) => [readJson(join(rootDir, dir, 'package.json')).name, dir]));
  const specsByDependency = new Map();

  const collect = (owner, pkg) => {
    for (const field of DEPENDENCY_FIELDS) {
      for (const [name, spec] of Object.entries(pkg[field] ?? {})) {
        if (/^(workspace|catalog):/.test(spec)) {
          problems.push(`${owner}: ${name}@${spec} uses a protocol npm does not support`);
          continue;
        }
        if (name.startsWith('@riftroom/')) {
          if (!workspaces.has(name)) problems.push(`${owner}: ${name} is not a workspace of this repository`);
          if (spec !== '*') problems.push(`${owner}: internal dependency ${name} must use "*", found "${spec}"`);
          continue;
        }
        if (!specsByDependency.has(name)) specsByDependency.set(name, new Map());
        specsByDependency.get(name).set(owner, spec);
      }
    }
  };

  collect('package.json', rootPkg);
  for (const [name, dir] of workspaces) {
    const pkg = readJson(join(rootDir, dir, 'package.json'));
    const owner = `${dir}/package.json`;
    if (!name?.startsWith('@riftroom/')) problems.push(`${owner}: workspace name must start with @riftroom/`);
    if (pkg.private !== true) problems.push(`${owner}: workspace must be private`);
    if (pkg.version !== '0.0.0') problems.push(`${owner}: workspace version must stay 0.0.0`);
    collect(owner, pkg);
    if (!lock.packages?.[dir]) problems.push(`package-lock.json: workspace ${dir} is missing from the lockfile`);
  }

  for (const [dependency, owners] of specsByDependency) {
    const specs = new Set(owners.values());
    if (specs.size > 1) {
      const detail = [...owners].map(([owner, spec]) => `${owner}=${spec}`).join(', ');
      problems.push(`${dependency} is declared with different versions: ${detail}`);
    }
  }

  // G10: every @riftroom/* entry installed under node_modules must be a link to a local workspace.
  for (const [path, entry] of Object.entries(lock.packages ?? {})) {
    const match = /(?:^|\/)node_modules\/(@riftroom\/[^/]+)$/.exec(path);
    if (!match) continue;
    const name = match[1];
    if (entry.link !== true || entry.resolved !== workspaces.get(name)) {
      problems.push(`package-lock.json: ${path} must link to the local workspace (found ${entry.resolved ?? entry.version ?? 'registry package'})`);
    }
  }

  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rootDir = resolve(process.argv[2] ?? '.');
  const problems = checkWorkspaces(rootDir);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`ERROR: ${problem}`);
    process.exitCode = 1;
  } else {
    console.log('Workspace dependencies: consistent versions, internal packages linked locally.');
  }
}
