/**
 * Small, bounded memory of view-only state that must outlive a remount of a module surface when it
 * moves between the Dock and the Stage (ADR-0006): today scroll offsets. Plain TS, outside React,
 * one per Workspace module. Least-recently-used entries are dropped beyond `limit`, so it cannot
 * grow without bound.
 */
export interface SurfaceMemory {
  get(key: string): number | undefined;
  set(key: string, value: number): void;
  clear(): void;
  readonly size: number;
}

export function createSurfaceMemory(limit = 64): SurfaceMemory {
  const values = new Map<string, number>();
  return {
    get(key) {
      const value = values.get(key);
      if (value !== undefined) {
        // Refresh recency.
        values.delete(key);
        values.set(key, value);
      }
      return value;
    },
    set(key, value) {
      values.delete(key);
      values.set(key, value);
      while (values.size > limit) values.delete(values.keys().next().value as string);
    },
    clear: () => values.clear(),
    get size() {
      return values.size;
    },
  };
}
