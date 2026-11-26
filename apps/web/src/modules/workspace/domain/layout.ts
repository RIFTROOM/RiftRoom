import type { DockableId, DockableRegistry } from './dockable';
import { fail, ok, type Result } from './result';
import { PARAM_VALUE } from './dockable';
import type { ActiveSurface } from './surface';

/** How a widget is presented in the Dock (DESIGN §5.2): next to another one, or alone. */
export type DockPlacement = 'dock-shared' | 'dock-full';

export interface DockSlot {
  readonly id: DockableId;
  readonly placement: DockPlacement;
}

export type StageContent =
  | { readonly kind: 'empty' }
  | { readonly kind: 'dockable'; readonly id: DockableId; readonly param: string | null };

/**
 * Serialisable description of the Workspace: plain data, no React nodes, no components.
 * Presentation maps it to @riftroom/ui (WorkspaceDock, WorkspaceStage).
 */
export interface WorkspaceLayout {
  readonly stage: StageContent;
  /** In fixed Dock order; never contains the module that is in the Stage. */
  readonly dock: readonly DockSlot[];
  /** The Infinite Rift is shown exactly when the Stage is empty. */
  readonly showRift: boolean;
}

export type LayoutError = 'unknown-dockable' | 'invalid-param';

/**
 * The single rule of the Workspace (ADR-0003, DESIGN §5.3): the Dock is every dockable module
 * minus the one in the Stage. "A module is never in two places" and "one module at most in the
 * Stage" hold by construction, not by checks. Pure and deterministic.
 */
export function computeLayout(surface: ActiveSurface, registry: DockableRegistry): Result<WorkspaceLayout, LayoutError> {
  if (surface.kind === 'dockable') {
    const definition = registry.get(surface.id);
    if (!definition) return fail('unknown-dockable');
    if (surface.param !== null && (definition.param === undefined || !PARAM_VALUE.test(surface.param))) return fail('invalid-param');
  }
  const stageId = surface.kind === 'dockable' ? surface.id : null;
  const docked = registry.all.filter((definition) => definition.id !== stageId);
  const placement: DockPlacement = docked.length > 1 ? 'dock-shared' : 'dock-full';
  return ok({
    stage: surface.kind === 'dockable' ? { kind: 'dockable', id: surface.id, param: surface.param } : { kind: 'empty' },
    dock: docked.map((definition) => ({ id: definition.id, placement })),
    showRift: surface.kind === 'empty',
  });
}

/** The default Workspace (WS-1): nothing in the Stage, every module in the Dock, the Rift visible. */
export function defaultLayout(registry: DockableRegistry): WorkspaceLayout {
  const result = computeLayout({ kind: 'empty' }, registry);
  if (!result.ok) throw new Error('Workspace: the empty layout is always valid.');
  return result.value;
}

/**
 * Checks every layout invariant; returns the violated ones (empty = valid). The construction
 * above makes violations impossible — this is the executable statement of the rules, used by
 * tests over every reachable layout.
 */
export function layoutViolations(layout: WorkspaceLayout, registry: DockableRegistry): string[] {
  const violations: string[] = [];
  const dockIds = layout.dock.map((slot) => slot.id);
  if (new Set(dockIds).size !== dockIds.length) violations.push('a module appears twice in the Dock');
  if (layout.stage.kind === 'dockable' && dockIds.includes(layout.stage.id)) violations.push('a module is in the Dock and the Stage at once');
  const placed = new Set([...dockIds, ...(layout.stage.kind === 'dockable' ? [layout.stage.id] : [])]);
  for (const definition of registry.all) if (!placed.has(definition.id)) violations.push(`module "${definition.id}" is nowhere`);
  for (const id of placed) if (!registry.get(id)) violations.push(`unknown module "${id}"`);
  const order = registry.all.map((definition) => definition.id).filter((id) => dockIds.includes(id));
  if (order.join() !== dockIds.join()) violations.push('the Dock is not in the fixed order');
  const expected: DockPlacement = dockIds.length > 1 ? 'dock-shared' : 'dock-full';
  if (layout.dock.some((slot) => slot.placement !== expected)) violations.push('wrong Dock placement');
  if (layout.showRift !== (layout.stage.kind === 'empty')) violations.push('the Rift must show exactly when the Stage is empty');
  return violations;
}
