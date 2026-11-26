import { describe, expect, it } from 'vitest';
import { DEFAULT_API_PORT, resolveApiPort } from '../src/platform/config/api-port.js';

describe('resolveApiPort', () => {
  it('defaults to 3000', () => {
    expect(resolveApiPort({})).toBe(DEFAULT_API_PORT);
    expect(resolveApiPort({ RIFTROOM_API_PORT: '  ' })).toBe(DEFAULT_API_PORT);
  });

  it('ignores the generic PORT used by other processes (e.g. the Vite dev server)', () => {
    expect(resolveApiPort({ PORT: '5173' })).toBe(DEFAULT_API_PORT);
  });

  it('uses RIFTROOM_API_PORT when it is set', () => {
    expect(resolveApiPort({ RIFTROOM_API_PORT: '4000', PORT: '5173' })).toBe(4000);
  });

  it.each(['abc', '0', '65536', '3000.5', '-1'])('rejects an invalid value %s', (value) => {
    expect(() => resolveApiPort({ RIFTROOM_API_PORT: value })).toThrow(/RIFTROOM_API_PORT/);
  });
});
