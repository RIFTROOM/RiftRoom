import { PARAM_VALUE, type DockableId, type DockableRegistry } from './dockable';
import type { LayoutPreferences } from './preferences';
import { fail, ok, type Result } from './result';
import { dockableSurface, EMPTY_SURFACE, type ActiveSurface } from './surface';

export type TransitionError = 'unknown-dockable' | 'invalid-param' | 'not-in-stage';

/**
 * WS-2 / WS-3 / WS-4: the surface after "open X in the Stage". With an explicit parameter it is
 * used (e.g. a conversation picked in the list); without one the module reopens where the user
 * left it (remembered parameter), or at its base route. Whatever was in the Stage goes back to the
 * Dock — that follows from computeLayout.
 */
export function planOpen(
  registry: DockableRegistry,
  id: DockableId,
  options: { param?: string | null; preferences?: LayoutPreferences } = {},
): Result<ActiveSurface, TransitionError> {
  const definition = registry.get(id);
  if (!definition) return fail('unknown-dockable');
  const param = options.param !== undefined ? options.param : (options.preferences?.lastParams[id] ?? null);
  if (param === null) return ok(dockableSurface(id));
  if (definition.param === undefined || !PARAM_VALUE.test(param)) return fail('invalid-param');
  return ok(dockableSurface(id, param));
}

/** WS-5: return X from the Stage to the Dock → the empty Stage. Refused if X is not in the Stage. */
export function planReturn(current: ActiveSurface | null, id: DockableId): Result<ActiveSurface, TransitionError> {
  if (current?.kind !== 'dockable' || current.id !== id) return fail('not-in-stage');
  return ok(EMPTY_SURFACE);
}
