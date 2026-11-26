import type { DockableRegistry } from '../domain/dockable';
import type { WorkspaceStore } from './state/workspace-store';
import type { WorkspaceUseCases } from './use-cases/workspace-use-cases';

/** What the rest of the app (presentation, providers) may use from the Workspace module. */
export interface WorkspaceApi {
  readonly registry: DockableRegistry;
  readonly store: WorkspaceStore;
  readonly useCases: WorkspaceUseCases;
}
