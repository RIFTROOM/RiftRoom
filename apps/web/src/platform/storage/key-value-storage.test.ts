import { describe, expect, it } from 'vitest';
import { createBrowserStorage, createMemoryStorage } from './key-value-storage';

describe('createMemoryStorage', () => {
  it('stores, reads and removes values', () => {
    const storage = createMemoryStorage({ a: '1' });
    expect(storage.get('a')).toBe('1');
    storage.set('b', '2');
    expect(storage.get('b')).toBe('2');
    storage.remove('a');
    expect(storage.get('a')).toBeNull();
  });
});

const blocked = () => {
  throw new DOMException('denied', 'SecurityError');
};

describe('createBrowserStorage', () => {
  it('namespaces keys in Web Storage', () => {
    const backing = new Map<string, string>();
    const storage = createBrowserStorage({
      getItem: (k) => backing.get(k) ?? null,
      setItem: (k, v) => void backing.set(k, v),
      removeItem: (k) => void backing.delete(k),
    });
    storage.set('layout', 'dock');
    expect(backing.get('riftroom:layout')).toBe('dock');
    expect(storage.get('layout')).toBe('dock');
    storage.remove('layout');
    expect(backing.has('riftroom:layout')).toBe(false);
  });

  it('never throws when Web Storage is blocked and keeps the value in memory', () => {
    const storage = createBrowserStorage({ getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(() => storage.set('layout', 'dock')).not.toThrow();
    expect(storage.get('layout')).toBe('dock');
    expect(() => storage.remove('layout')).not.toThrow();
    expect(createBrowserStorage(undefined).get('x')).toBeNull();
  });
});
