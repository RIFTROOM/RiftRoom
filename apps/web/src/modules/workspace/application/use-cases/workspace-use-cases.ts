import type { DockableId, DockableRegistry } from '../../domain/dockable';
import { computeLayout } from '../../domain/layout';
import { DEFAULT_PREFERENCES, rememberSurface, sanitizePreferences } from '../../domain/preferences';
import type { Result } from '../../domain/result';
import { fail, ok } from '../../domain/result';
import { parseSurfacePath, surfacePath } from '../../domain/surface';
import { planOpen, planReturn, type TransitionError } from '../../domain/transitions';
import type { LayoutPreferencesPort } from '../ports/layout-preferences.port';
import type { SurfaceNavigatorPort } from '../ports/surface-navigator.port';
import type { WorkspaceStore } from '../state/workspace-store';

export interface WorkspaceUseCaseDeps {
  readonly registry: DockableRegistry;
  readonly store: WorkspaceStore;
  readonly navigator: SurfaceNavigatorPort;
  readonly preferences: LayoutPreferencesPort;
  /** Called by resetLayout (e.g. to forget remembered view state). */
  readonly onReset?: () => void;
}

export type OpenError = TransitionError | 'unroutable';

/**
 * Workspace use cases. They decide with the domain, change the URL through the navigator, and
 * never touch React, the router or storage directly. The layout itself only changes in
 * `syncWithNavigation` — i.e. always as a consequence of the URL.
 */
export function createWorkspaceUseCases({ registry, store, navigator, preferences, onReset }: WorkspaceUseCaseDeps) {
  /** URL → surface → layout; remembers where a module was opened. Unknown paths keep the last valid layout. */
  function syncWithNavigation(path: string = navigator.currentPath()): void {
    const surface = parseSurfacePath(path, registry);
    if (surface === null) {
      store.setState({ surface: null });
      return;
    }
    const layout = computeLayout(surface, registry);
    if (!layout.ok) {
      store.setState({ surface: null });
      return;
    }
    const before = store.getState().preferences;
    const after = rememberSurface(before, surface, registry);
    store.setState({ surface, layout: layout.value, preferences: after });
    if (after !== before) preferences.write(after);
  }

  /** Where "open X" leads right now (also the `href` of navigation links). */
  function stagePath(id: DockableId, param?: string | null): Result<string, OpenError> {
    const planned = planOpen(registry, id, { param, preferences: store.getState().preferences });
    if (!planned.ok) return planned;
    const path = surfacePath(planned.value, registry);
    return path === null ? fail('unroutable') : ok(path);
  }

  /** WS-2 / WS-3 / WS-4: open a module (Chat, Music…) in the Stage; the previous one returns to the Dock. */
  function openInStage(id: DockableId, param?: string | null): Result<string, OpenError> {
    const path = stagePath(id, param);
    if (path.ok && path.value !== navigator.currentPath()) navigator.navigate(path.value);
    return path;
  }

  /** WS-5: return the module in the Stage to the Dock; the Stage becomes empty (the Rift). */
  function returnToDock(id: DockableId): Result<string, TransitionError> {
    const planned = planReturn(store.getState().surface, id);
    if (!planned.ok) return planned;
    navigator.navigate('/');
    return ok('/');
  }

  /** "Головна": the empty Stage with every module in the Dock (WS-1). */
  function goHome(): void {
    if (navigator.currentPath() !== '/') navigator.navigate('/');
  }

  /**
   * Read the stored preferences once at start-up. Corrupted, foreign or unknown-version data are
   * replaced by defaults (and the bad record removed), invalid entries dropped. Never changes the URL.
   */
  function restorePreferences(): void {
    const stored = preferences.read();
    if (stored.status === 'missing') {
      store.setState({ preferences: DEFAULT_PREFERENCES, preferencesStatus: 'empty' });
      return;
    }
    if (stored.status !== 'found') {
      if (stored.status === 'corrupted') preferences.clear();
      store.setState({ preferences: DEFAULT_PREFERENCES, preferencesStatus: stored.status });
      return;
    }
    const { preferences: sanitized, issue } = sanitizePreferences(stored.value, registry);
    if (issue === 'unknown-version' || issue === 'invalid-shape') preferences.clear();
    else if (issue === 'entries-dropped') preferences.write(sanitized);
    store.setState({ preferences: sanitized, preferencesStatus: issue });
  }

  /** Forget the preferences and show the default Workspace. */
  function resetLayout(): void {
    preferences.clear();
    onReset?.();
    store.setState({ preferences: DEFAULT_PREFERENCES, preferencesStatus: 'empty' });
    if (navigator.currentPath() !== '/') navigator.navigate('/');
    else syncWithNavigation('/');
  }

  return { syncWithNavigation, stagePath, openInStage, returnToDock, goHome, restorePreferences, resetLayout };
}

export type WorkspaceUseCases = ReturnType<typeof createWorkspaceUseCases>;
