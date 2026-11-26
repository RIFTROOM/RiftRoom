import type { LayoutPreferencesPort } from '../../application/ports/layout-preferences.port';

/**
 * The app's key-value storage, structurally (the module does not import platform/ — rule F4; the
 * composition root passes `dependencies.storage`). One storage system for the whole app.
 */
export interface PreferenceStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export const LAYOUT_PREFERENCES_KEY = 'workspace.layout';

/** Versioned JSON under one key. Corrupted data are reported, not thrown; validation is the module's job. */
export function createStorageLayoutPreferences(storage: PreferenceStorage, key = LAYOUT_PREFERENCES_KEY): LayoutPreferencesPort {
  return {
    read() {
      let raw: string | null;
      try {
        raw = storage.get(key);
      } catch {
        return { status: 'unavailable' };
      }
      if (raw === null) return { status: 'missing' };
      try {
        return { status: 'found', value: JSON.parse(raw) as unknown };
      } catch {
        return { status: 'corrupted' };
      }
    },
    write(preferences) {
      try {
        storage.set(key, JSON.stringify(preferences));
      } catch {
        // Preferences are a convenience: losing them must never break the Workspace.
      }
    },
    clear() {
      try {
        storage.remove(key);
      } catch {
        // Same as above.
      }
    },
  };
}
