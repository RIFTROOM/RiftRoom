import type { SurfaceNavigatorPort } from '../../application/ports/surface-navigator.port';

export interface MemorySurfaceNavigator extends SurfaceNavigatorPort {
  /** Browser-like history for tests. */
  back(): void;
  forward(): void;
  readonly entries: readonly string[];
}

/** In-memory SurfaceNavigatorPort with a history stack (use-case tests without a browser). */
export function createMemorySurfaceNavigator(initialPath = '/'): MemorySurfaceNavigator {
  const entries = [initialPath];
  let index = 0;
  const listeners = new Set<(path: string) => void>();
  const emit = () => {
    for (const listener of listeners) listener(entries[index] as string);
  };
  return {
    get entries() {
      return entries.slice(0, index + 1);
    },
    currentPath: () => entries[index] as string,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    navigate(path, options) {
      if (options?.replace) entries[index] = path;
      else {
        entries.splice(index + 1);
        entries.push(path);
        index += 1;
      }
      emit();
    },
    back() {
      if (index === 0) return;
      index -= 1;
      emit();
    },
    forward() {
      if (index >= entries.length - 1) return;
      index += 1;
      emit();
    },
  };
}
