/*
 * Dockable modules as the Workspace sees them: opaque ids with a fixed Dock order and a URL base.
 * The Workspace does not know what "chat" or "music" are (ADR-0003, rule F7); the composition root
 * registers the definitions.
 */

export type DockableId = string;

export interface DockableDefinition {
  readonly id: DockableId;
  /** Fixed place in the Dock: 0 = top (DESIGN §5: Chat on top, Music below). */
  readonly dockOrder: number;
  /** Stage route of the module, e.g. `/chat`. One segment, lowercase. */
  readonly basePath: `/${string}`;
  /**
   * Optional single route parameter after the base path, e.g. `conversationId` for
   * `/chat/:conversationId`. Its value is an opaque id the Workspace only validates and carries.
   */
  readonly param?: string;
  /** false — "open X" always leads to the base route: the parameter is a section of a page, not a place to come back to. */
  readonly rememberParam?: false;
}

export interface DockableRegistry {
  /** Sorted by `dockOrder` (ties: by id) — the Dock order. */
  readonly all: readonly DockableDefinition[];
  get(id: DockableId): DockableDefinition | undefined;
}

const BASE_PATH = /^\/[a-z][a-z0-9-]*$/;
const PARAM_NAME = /^[a-zA-Z][a-zA-Z0-9]*$/;
/** Paths owned by the app outside the Workspace; a dockable cannot take them. */
const RESERVED = new Set(['/login', '/register']);

/** Opaque route parameter values: ids, never free text or personal data. */
export const PARAM_VALUE = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Validates the definitions once, at composition time: a misconfigured registry is a programmer
 * error and must fail fast, not produce an impossible layout later.
 */
export function createDockableRegistry(definitions: readonly DockableDefinition[]): DockableRegistry {
  const ids = new Set<string>();
  const paths = new Set<string>();
  for (const definition of definitions) {
    if (!definition.id) throw new Error('Workspace: a dockable needs an id.');
    if (ids.has(definition.id)) throw new Error(`Workspace: duplicate dockable id "${definition.id}".`);
    if (!BASE_PATH.test(definition.basePath) || RESERVED.has(definition.basePath)) {
      throw new Error(`Workspace: invalid base path "${definition.basePath}" for "${definition.id}".`);
    }
    if (paths.has(definition.basePath)) throw new Error(`Workspace: duplicate base path "${definition.basePath}".`);
    if (definition.param !== undefined && !PARAM_NAME.test(definition.param)) {
      throw new Error(`Workspace: invalid parameter name "${definition.param}" for "${definition.id}".`);
    }
    if (!Number.isFinite(definition.dockOrder)) throw new Error(`Workspace: invalid dock order for "${definition.id}".`);
    ids.add(definition.id);
    paths.add(definition.basePath);
  }
  const all = [...definitions].toSorted((a, b) => a.dockOrder - b.dockOrder || a.id.localeCompare(b.id));
  const byId = new Map(all.map((definition) => [definition.id, definition]));
  return { all, get: (id) => byId.get(id) };
}
