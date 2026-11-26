import { createStore, type StoreApi } from 'zustand/vanilla';
import type { DockableRegistry } from '../../domain/dockable';
import { defaultLayout, type WorkspaceLayout } from '../../domain/layout';
import { DEFAULT_PREFERENCES, type LayoutPreferences, type PreferencesIssue } from '../../domain/preferences';
import type { ActiveSurface } from '../../domain/surface';

export type PreferencesStatus = PreferencesIssue | 'corrupted' | 'unavailable';

export interface WorkspaceState {
  /** Surface of the current route; `null` when the route is outside the Workspace (Auth, 404). */
  readonly surface: ActiveSurface | null;
  /** Last valid layout — kept while the app is on a non-Workspace route. */
  readonly layout: WorkspaceLayout;
  readonly preferences: LayoutPreferences;
  /** What happened when the stored preferences were read (diagnostics, tests). */
  readonly preferencesStatus: PreferencesStatus;
}

export type WorkspaceStore = StoreApi<WorkspaceState>;

/** Application state of the Workspace, outside React (zustand/vanilla — rule L4). */
export function createWorkspaceStore(registry: DockableRegistry): WorkspaceStore {
  return createStore<WorkspaceState>(() => ({
    surface: null,
    layout: defaultLayout(registry),
    preferences: DEFAULT_PREFERENCES,
    preferencesStatus: 'empty',
  }));
}
