import type { LayoutPreferencesPort, StoredPreferences } from '../../application/ports/layout-preferences.port';

/** In-memory LayoutPreferencesPort; `initial` simulates what a previous session left behind. */
export function createMemoryLayoutPreferences(initial: StoredPreferences = { status: 'missing' }): LayoutPreferencesPort & { readonly stored: StoredPreferences } {
  let stored = initial;
  return {
    get stored() {
      return stored;
    },
    // A copy, like the JSON adapter: callers can never mutate what is stored.
    read: () => (stored.status === 'found' ? { status: 'found', value: structuredClone(stored.value) } : stored),
    write(preferences) {
      stored = { status: 'found', value: JSON.parse(JSON.stringify(preferences)) as unknown };
    },
    clear() {
      stored = { status: 'missing' };
    },
  };
}
