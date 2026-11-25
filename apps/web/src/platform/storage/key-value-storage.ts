/**
 * Non-secret client preferences (layout, last opened surface…). Never tokens, passwords or
 * personal data — the session lives in an HttpOnly cookie (ARCHITECTURE §6).
 */
export interface KeyValueStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

/** Process-local storage: tests, private mode, and the fallback when Web Storage is unavailable. */
export function createMemoryStorage(initial: Readonly<Record<string, string>> = {}): KeyValueStorage {
  const values = new Map(Object.entries(initial));
  return {
    get: (key) => values.get(key) ?? null,
    set: (key, value) => {
      values.set(key, value);
    },
    remove: (key) => {
      values.delete(key);
    },
  };
}

/**
 * Web Storage under a namespace (`riftroom:<key>`). Access can throw (blocked site data, quota,
 * Safari private mode): every call is guarded and degrades to an in-memory copy, so a preference
 * write never breaks the app.
 */
export function createBrowserStorage(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined, namespace = 'riftroom'): KeyValueStorage {
  const fallback = createMemoryStorage();
  const full = (key: string) => `${namespace}:${key}`;
  return {
    get(key) {
      try {
        return storage?.getItem(full(key)) ?? fallback.get(key);
      } catch {
        return fallback.get(key);
      }
    },
    set(key, value) {
      fallback.set(key, value);
      try {
        storage?.setItem(full(key), value);
      } catch {
        // Keep the in-memory copy only.
      }
    },
    remove(key) {
      fallback.remove(key);
      try {
        storage?.removeItem(full(key));
      } catch {
        // Nothing to clean up.
      }
    },
  };
}
