import { Suspense, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useWorkspaceContext } from './context';

const VIEWPORT = '[data-slot="scroll-area-viewport"]';

/**
 * Wraps one module surface wherever it is rendered (Dock or Stage). A move re-renders the module
 * into another container — it remounts (ADR-0006) — so this frame:
 * - marks the surface (`data-dockable-surface`) for focus management;
 * - restores and records the scroll offsets of the surface's scroll areas in the Workspace's
 *   SurfaceMemory, keyed by module, route parameter and the scroll area's accessible name.
 * Layout-neutral (`display: contents`).
 */
export function SurfaceFrame({ id, param, children }: { id: string; param: string | null; children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <ScrollMemory id={id} param={param}>
        {children}
      </ScrollMemory>
    </Suspense>
  );
}

// Inside the Suspense boundary, so its layout effect runs once the (lazy) surface is in the DOM.
function ScrollMemory({ id, param, children }: { id: string; param: string | null; children: ReactNode }) {
  const { workspace } = useWorkspaceContext();
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const memory = workspace.surfaceMemory;
    const cleanups = [...root.querySelectorAll<HTMLElement>(VIEWPORT)].map((viewport, index) => {
      const name = viewport.querySelector('[aria-label]')?.getAttribute('aria-label') ?? String(index);
      const key = `${id}:${param ?? ''}:${name}`;
      const saved = memory.get(key);
      if (saved !== undefined) viewport.scrollTop = saved;
      const record = () => memory.set(key, viewport.scrollTop);
      viewport.addEventListener('scroll', record, { passive: true });
      return () => viewport.removeEventListener('scroll', record);
    });
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, [workspace, id, param]);

  return (
    <div ref={ref} data-dockable-surface={id} className="contents">
      {children}
    </div>
  );
}
