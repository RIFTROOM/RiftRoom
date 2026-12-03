// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  exports: Record<string, string>;
  dependencies: Record<string, string>;
  peerDependencies: Record<string, string>;
};
const mainEntry = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');

describe('package boundaries', () => {
  it('exposes explicit entries only (no wildcards, G6)', () => {
    expect(Object.keys(pkg.exports).toSorted()).toEqual(['.', './motion', './styles.css', './tokens']);
    for (const key of Object.keys(pkg.exports)) expect(key).not.toContain('*');
  });

  it('keeps React and Tailwind as peers so the app owns a single copy', () => {
    for (const name of ['react', 'react-dom', 'tailwindcss']) {
      expect(pkg.peerDependencies[name], name).toBeDefined();
      expect(pkg.dependencies[name], name).toBeUndefined();
    }
  });

  it('does not re-export the motion entry from the main entry', () => {
    expect(mainEntry).not.toMatch(/['"]\.\/motion/);
  });
});
