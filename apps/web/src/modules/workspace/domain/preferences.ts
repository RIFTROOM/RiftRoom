import { PARAM_VALUE, type DockableId, type DockableRegistry } from './dockable';
import type { ActiveSurface } from './surface';

/*
 * Workspace preferences: only what the Workspace needs, nothing personal or secret.
 * The URL decides what is in the Stage; preferences never override it. They only answer
 * "where should module X reopen?" when the user opens it without saying where (WS-8: the layout
 * comes back after a reload through the URL plus these local settings).
 */

export const PREFERENCES_VERSION = 1;

export interface LayoutPreferences {
  readonly version: typeof PREFERENCES_VERSION;
  /** Last route parameter per module (opaque ids, e.g. the last conversation), validated. */
  readonly lastParams: Readonly<Record<DockableId, string>>;
}

export const DEFAULT_PREFERENCES: LayoutPreferences = { version: PREFERENCES_VERSION, lastParams: {} };

export type PreferencesIssue = 'none' | 'empty' | 'unknown-version' | 'invalid-shape' | 'entries-dropped';

/**
 * Untrusted stored data → valid preferences. Anything unexpected falls back to safe defaults
 * (unknown or future version, wrong shape) or is dropped entry by entry (unknown module, a module
 * without a parameter, an invalid id). Never throws.
 */
export function sanitizePreferences(raw: unknown, registry: DockableRegistry): { preferences: LayoutPreferences; issue: PreferencesIssue } {
  if (raw === null || raw === undefined) return { preferences: DEFAULT_PREFERENCES, issue: 'empty' };
  if (typeof raw !== 'object' || Array.isArray(raw)) return { preferences: DEFAULT_PREFERENCES, issue: 'invalid-shape' };
  const record = raw as { version?: unknown; lastParams?: unknown };
  if (record.version !== PREFERENCES_VERSION) return { preferences: DEFAULT_PREFERENCES, issue: 'unknown-version' };
  if (typeof record.lastParams !== 'object' || record.lastParams === null || Array.isArray(record.lastParams)) {
    return { preferences: DEFAULT_PREFERENCES, issue: 'invalid-shape' };
  }
  const lastParams: Record<DockableId, string> = {};
  let dropped = false;
  for (const [id, value] of Object.entries(record.lastParams)) {
    const definition = registry.get(id);
    if (definition?.param !== undefined && definition.rememberParam !== false && typeof value === 'string' && PARAM_VALUE.test(value)) lastParams[id] = value;
    else dropped = true;
  }
  return { preferences: { version: PREFERENCES_VERSION, lastParams }, issue: dropped ? 'entries-dropped' : 'none' };
}

/** After a navigation: remember where a module with a parameter was opened. Unchanged otherwise. */
export function rememberSurface(preferences: LayoutPreferences, surface: ActiveSurface, registry: DockableRegistry): LayoutPreferences {
  if (surface.kind !== 'dockable' || surface.param === null) return preferences;
  const definition = registry.get(surface.id);
  if (definition?.param === undefined || definition.rememberParam === false) return preferences;
  if (preferences.lastParams[surface.id] === surface.param) return preferences;
  return { version: PREFERENCES_VERSION, lastParams: { ...preferences.lastParams, [surface.id]: surface.param } };
}
