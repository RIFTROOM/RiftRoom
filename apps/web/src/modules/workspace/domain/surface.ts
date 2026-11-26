import { PARAM_VALUE, type DockableId, type DockableRegistry } from './dockable';

/**
 * What the Stage shows. The URL is the source of truth (ADR-0003): a surface is always derived
 * from a path and turned back into one, never stored independently of it.
 */
export type ActiveSurface =
  /** `/` — empty Stage with the Infinite Rift. */
  | { readonly kind: 'empty' }
  /** A dockable module in the Stage, with its optional route parameter (e.g. a conversation id). */
  | { readonly kind: 'dockable'; readonly id: DockableId; readonly param: string | null };

export const EMPTY_SURFACE: ActiveSurface = { kind: 'empty' };

export const dockableSurface = (id: DockableId, param: string | null = null): ActiveSurface => ({ kind: 'dockable', id, param });

/**
 * Path → surface. `null` when the path is not a Workspace surface (Auth, Not Found…) or is
 * malformed (unknown module, a parameter the module does not take, an invalid id). Trailing
 * slashes are tolerated; query and hash are ignored.
 */
export function parseSurfacePath(path: string, registry: DockableRegistry): ActiveSurface | null {
  const pathname = path.split(/[?#]/, 1)[0] ?? '';
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return EMPTY_SURFACE;
  const definition = registry.all.find((candidate) => candidate.basePath === `/${segments[0]}`);
  if (!definition || segments.length > 2) return null;
  if (segments.length === 1) return dockableSurface(definition.id);
  const raw = safeDecode(segments[1] ?? '');
  if (definition.param === undefined || raw === null || !PARAM_VALUE.test(raw)) return null;
  return dockableSurface(definition.id, raw);
}

/** Surface → canonical path (no trailing slash). `null` for a surface the registry cannot express. */
export function surfacePath(surface: ActiveSurface, registry: DockableRegistry): string | null {
  if (surface.kind === 'empty') return '/';
  const definition = registry.get(surface.id);
  if (!definition) return null;
  if (surface.param === null) return definition.basePath;
  if (definition.param === undefined || !PARAM_VALUE.test(surface.param)) return null;
  return `${definition.basePath}/${encodeURIComponent(surface.param)}`;
}

export function sameSurface(a: ActiveSurface | null, b: ActiveSurface | null): boolean {
  if (a === null || b === null) return a === b;
  if (a.kind === 'empty' || b.kind === 'empty') return a.kind === b.kind;
  return a.id === b.id && a.param === b.param;
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}
