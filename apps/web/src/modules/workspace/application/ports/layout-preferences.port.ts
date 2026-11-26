import type { LayoutPreferences } from '../../domain/preferences';

/** What the store held, before validation. Adapters never throw. */
export type StoredPreferences =
  | { readonly status: 'found'; readonly value: unknown }
  | { readonly status: 'missing' }
  /** Present but not valid JSON. */
  | { readonly status: 'corrupted' }
  /** Storage cannot be used (blocked site data, private mode). */
  | { readonly status: 'unavailable' };

/** Persistence of non-secret Workspace preferences (`localStorage` in the app, memory in tests). */
export interface LayoutPreferencesPort {
  read(): StoredPreferences;
  write(preferences: LayoutPreferences): void;
  clear(): void;
}
