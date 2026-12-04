// Public API of the Workspace module (ADR-0003, ARCHITECTURE §4.5). Other parts of the app use
// only this file; the factory (workspace.module.ts) and the adapters (infrastructure/index.ts)
// are wired by the composition root alone (rule F3b).
import { createDockableRegistry, type DockableDefinition } from './domain/dockable';
import { parseSurfacePath } from './domain/surface';

export type { DockableDefinition, DockableId } from './domain/dockable';
export type { ActiveSurface } from './domain/surface';
export type { DockPlacement, DockSlot, StageContent, WorkspaceLayout } from './domain/layout';
export type { LayoutPreferences } from './domain/preferences';
export type { WorkspaceApi } from './application/workspace-api';
export type { WorkspaceState } from './application/state/workspace-store';
export type { DockableSurface, DockableSurfaceProps, WorkspaceAccount, WorkspaceContextValue } from './presentation/context';
export { WorkspaceProvider } from './presentation/WorkspaceProvider';

/** The view is a lazy chunk: the Auth screens never load the Workspace UI. */
export const loadWorkspaceView = () => import('./presentation/WorkspaceView');

export interface WorkspaceRoutePattern {
  /** `null` for the index route (`/`). */
  readonly path: string | null;
  /** Dockable shown in the Stage on this route; `null` for the empty Stage. */
  readonly dockableId: string | null;
}

/**
 * The Workspace routes the router must know, derived from the dockable definitions — one source
 * for paths: `/`, `/<base>` and `/<base>/:<param>` when the module takes a parameter.
 */
export function workspaceRoutePatterns(definitions: readonly DockableDefinition[]): WorkspaceRoutePattern[] {
  const registry = createDockableRegistry(definitions);
  return [
    { path: null, dockableId: null },
    ...registry.all.flatMap((definition) => {
      const base = definition.basePath.slice(1);
      const own = { path: base, dockableId: definition.id };
      return definition.param ? [own, { path: `${base}/:${definition.param}`, dockableId: definition.id }] : [own];
    }),
  ];
}

/** Validator for the router: does this path denote a Workspace surface (`/chat/<valid id>`…)? */
export function createSurfacePathValidator(definitions: readonly DockableDefinition[]): (path: string) => boolean {
  const registry = createDockableRegistry(definitions);
  return (path) => parseSurfacePath(path, registry) !== null;
}
