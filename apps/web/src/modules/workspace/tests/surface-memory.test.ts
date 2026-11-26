import { describe, expect, it } from 'vitest';
import { createSurfaceMemory } from '../application/state/surface-memory';

describe('SurfaceMemory', () => {
  it('stores and returns offsets by key', () => {
    const memory = createSurfaceMemory();
    memory.set('chat:c1:Повідомлення', 240);
    expect(memory.get('chat:c1:Повідомлення')).toBe(240);
    expect(memory.get('chat:c2:Повідомлення')).toBeUndefined();
  });

  it('is bounded: least recently used keys are dropped (no unbounded growth)', () => {
    const memory = createSurfaceMemory(3);
    memory.set('a', 1);
    memory.set('b', 2);
    memory.set('c', 3);
    memory.get('a');
    memory.set('d', 4);
    expect(memory.size).toBe(3);
    expect(memory.get('b')).toBeUndefined();
    expect(memory.get('a')).toBe(1);
    memory.clear();
    expect(memory.size).toBe(0);
  });
});
