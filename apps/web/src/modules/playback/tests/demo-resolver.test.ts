import { describe, expect, it } from 'vitest';
import { createDemoResolver } from '../infrastructure/demo';

describe('the resolver of the demo', () => {
  const { signal } = new AbortController();

  it('gives the file of a known track; an unknown one is unavailable', async () => {
    const resolver = createDemoResolver(async (id) => (id === 't1' ? { url: '/local-music/t1/audio', mimeType: 'audio/mp4' } : null));
    expect(await resolver.resolve('t1', { signal })).toMatchObject({ provider: 'local-audio', media: { kind: 'stream', url: '/local-music/t1/audio', mimeType: 'audio/mp4' } });
    await expect(resolver.resolve('t9', { signal })).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('a library that cannot be read is a network error, not a missing track', async () => {
    const resolver = createDemoResolver(() => Promise.reject(new Error('offline')));
    await expect(resolver.resolve('t1', { signal })).rejects.toMatchObject({ code: 'network' });
  });
});
