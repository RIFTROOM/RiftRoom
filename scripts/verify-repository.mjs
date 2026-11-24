import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();
const failures = [];
const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const pkg = readJson('package.json');
const lock = readJson('package-lock.json');

if (!pkg.private) failures.push('Root workspace must remain private.');
if (!Array.isArray(pkg.workspaces) || !pkg.workspaces.includes('apps/*') || !pkg.workspaces.includes('packages/*')) {
  failures.push('npm workspaces must include apps/* and packages/*.');
}
if (pkg.packageManager && !pkg.packageManager.startsWith('npm@')) failures.push('Only npm is allowed.');
if (lock.lockfileVersion !== 3 || lock.name !== pkg.name || lock.version !== pkg.version) {
  failures.push('Root lockfile does not match package.json.');
}

const forbiddenPaths = new Set(['pnpm-lock.yaml', 'pnpm-workspace.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb']);
for (const path of forbiddenPaths) {
  if (existsSync(join(root, path))) failures.push('Forbidden package-manager file: ' + path);
}

function walk(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', 'build', '.turbo', 'coverage'].includes(entry.name)) continue;
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
    } else if (entry.name === 'package.json') {
      const rel = relative(root, fullPath);
      try {
        const data = JSON.parse(readFileSync(fullPath, 'utf8'));
        const all = { ...data.dependencies, ...data.devDependencies, ...data.peerDependencies };
        for (const [name, version] of Object.entries(all)) {
          if (/^(@module-federation\/|webpack-module-federation|pnpm$)/.test(name) || String(version).startsWith('workspace:')) {
            failures.push('Unsupported dependency in ' + rel + ': ' + name + '@' + version);
          }
        }
      } catch (error) { failures.push('Invalid JSON in ' + rel + ': ' + error.message); }
    }
  }
}
walk(join(root, 'apps'));
walk(join(root, 'packages'));

if (failures.length) {
  for (const failure of failures) console.error('ERROR:', failure);
  process.exitCode = 1;
} else {
  console.log('Repository structure, npm lockfile, and package-manager policy: OK');
}
