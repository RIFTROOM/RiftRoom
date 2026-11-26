import { describe, expect, it } from 'vitest';
import { currentItem, upNext } from '../domain/queue';
import { createDemoMusicApi } from '../infrastructure/demo';
import { describeMusicApiContract } from './music-api.contract';

describeMusicApiContract('demo adapter', createDemoMusicApi);

describe('demo music data', () => {
  it('keeps the demo content of the Workspace: "Midnight Echo" now, three tracks up next', async () => {
    const queue = await createDemoMusicApi().getQueue();
    expect(currentItem(queue)?.track).toMatchObject({ id: 't1', title: 'Midnight Echo', artists: ['Ambient Session'], durationMs: 381_000 });
    expect(upNext(queue).map((item) => item.track.title)).toEqual(['Northern Lights', 'Тиша над Дніпром', 'Low Tide']);
  });
});
