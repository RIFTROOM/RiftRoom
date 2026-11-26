import type { LayoutPreferencesPort } from './application/ports/layout-preferences.port';
import type { SurfaceNavigatorPort } from './application/ports/surface-navigator.port';
import { createWorkspaceStore } from './application/state/workspace-store';
import { createWorkspaceUseCases } from './application/use-cases/workspace-use-cases';
import type { WorkspaceApi } from './application/workspace-api';
import { createDockableRegistry, type DockableDefinition } from './domain/dockable';

export interface WorkspaceModuleDeps {
  /** Dockable modules registered by the composition root (Chat, Music). */
  readonly dockables: readonly DockableDefinition[];
  readonly navigator: SurfaceNavigatorPort;
  readonly preferences: LayoutPreferencesPort;
}

export interface WorkspaceModule extends WorkspaceApi {
  /** Stops following the navigator. Idempotent. */
  dispose(): void;
}

/**
 * Factory of the Workspace module. Called once by the composition root (rule F3b): it restores
 * preferences, syncs with the current URL and follows every later navigation (incl. Back / Forward).
 * Imports no adapters — they arrive as ports.
 */
export function createWorkspaceModule({ dockables, navigator, preferences }: WorkspaceModuleDeps): WorkspaceModule {
  const registry = createDockableRegistry(dockables);
  const store = createWorkspaceStore(registry);
  const useCases = createWorkspaceUseCases({ registry, store, navigator, preferences });
  useCases.restorePreferences();
  useCases.syncWithNavigation();
  let unsubscribe: (() => void) | null = navigator.subscribe((path) => useCases.syncWithNavigation(path));
  return {
    registry,
    store,
    useCases,
    dispose() {
      unsubscribe?.();
      unsubscribe = null;
    },
  };
}
