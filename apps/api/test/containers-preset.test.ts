import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTAINER_LABELS, MAILPIT_IMAGE, POSTGRES_IMAGE, REDIS_COMMAND, REDIS_IMAGE } from './containers/preset.js';

/*
 * Runs without Docker (regular unit tests): the Testcontainers preset must use exactly the images and the
 * Redis configuration of infrastructure/docker/compose.dev.yml, so integration tests run against what
 * developers run. Updating an image means updating both — this test fails until they agree.
 */
const compose = readFileSync(new URL('../../../infrastructure/docker/compose.dev.yml', import.meta.url), 'utf8');

describe('Testcontainers preset', () => {
  it('pins the PostgreSQL and Redis images of compose.dev.yml, by tag and digest', () => {
    expect(POSTGRES_IMAGE).toMatch(/^postgres:18\.\d+-[a-z]+@sha256:[0-9a-f]{64}$/);
    expect(REDIS_IMAGE).toMatch(/^redis:\d+\.\d+\.\d+@sha256:[0-9a-f]{64}$/);
    expect(compose).toContain(`image: ${POSTGRES_IMAGE}\n`);
    expect(compose).toContain(`image: ${REDIS_IMAGE}\n`);
  });

  it('pins the Mailpit image of compose.dev.yml, by tag and digest (Stage 6.3)', () => {
    expect(MAILPIT_IMAGE).toMatch(/^axllent\/mailpit:v\d+\.\d+\.\d+@sha256:[0-9a-f]{64}$/);
    expect(compose).toContain(`image: ${MAILPIT_IMAGE}\n`);
  });

  it('starts Redis with the command of compose.dev.yml (AOF, noeviction)', () => {
    const quoted = REDIS_COMMAND.map((part) => (part === 'yes' ? `'yes'` : part)).join(', ');
    expect(compose).toContain(`command: [${quoted}]`);
  });

  it('labels its containers, so CI can prove none is left behind', () => {
    expect(CONTAINER_LABELS).toEqual({ 'org.riftroom.test': 'containers' });
  });
});
