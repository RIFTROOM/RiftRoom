import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readJson = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const pkg = readJson('package.json');

test('every exported preset file exists and is valid JSON', () => {
  for (const target of Object.values(pkg.exports)) {
    assert.doesNotThrow(() => readJson(target.replace(/^\.\//, '')), `invalid or missing: ${target}`);
  }
});

test('base TypeScript preset keeps strict type checking enabled', () => {
  const { compilerOptions } = readJson('tsconfig/base.json');
  for (const flag of ['strict', 'noUncheckedIndexedAccess', 'verbatimModuleSyntax', 'isolatedModules']) {
    assert.equal(compilerOptions[flag], true, `${flag} must stay enabled`);
  }
});

test('react and node presets extend the base preset', () => {
  assert.equal(readJson('tsconfig/react.json').extends, './base.json');
  assert.equal(readJson('tsconfig/node.json').extends, './base.json');
});

test('react preset resolves workspace sources through the @riftroom/source condition', () => {
  const { compilerOptions } = readJson('tsconfig/react.json');
  assert.deepEqual(compilerOptions.customConditions, ['@riftroom/source']);
  assert.equal(compilerOptions.noEmit, true);
});

test('oxlint presets fail on correctness problems and forbid dangerouslySetInnerHTML', () => {
  assert.equal(readJson('oxlint/base.json').categories.correctness, 'error');
  assert.equal(readJson('oxlint/react.json').rules['react/no-danger'], 'error');
});
