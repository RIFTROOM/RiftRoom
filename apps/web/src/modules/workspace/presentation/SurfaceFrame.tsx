import { Suspense, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useWorkspaceContext } from './context';

const VIEWPORT = '[data-slot="scroll-area-viewport"]';

/**
 * Wraps one module surface wherever it is rendered (Dock or Stage). A move re-renders the module
 * into another container — it remounts (ADR-0006) — so this frame:
 * - marks the surface (`data-dockable-surface`) for focus management;
 * - restores and records the scroll offsets of the surface's scroll areas in the Workspace's
 *   SurfaceMemory, keyed by module, route parameter and the scroll area's accessible name —
 *   including scroll areas that appear after the mount (module data loaded asynchronously).
 * Layout-neutral (`display: contents`).
 */
export function SurfaceFrame({ id, param, onReady, children }: { id: string; param: string | null; onReady?: (id: string) => void; children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <ScrollMemory id={id} param={param} onReady={onReady}>
        {children}
      </ScrollMemory>
    </Suspense>
  );
}

// Inside the Suspense boundary, so its layout effect runs once the (lazy) surface is in the DOM.
function ScrollMemory({ id, param, onReady, children }: { id: string; param: string | null; onReady?: (id: string) => void; children: ReactNode }) {
  const { workspace } = useWorkspaceContext();
  const ref = useRef<HTMLDivElement>(null);

  // The (lazy) surface is in the DOM now: whoever waits for it (focus after a move) may act.
  useLayoutEffect(() => {
    onReady?.(id);
  }, [id, onReady]);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const memory = workspace.surfaceMemory;
    const viewports = () => [...root.querySelectorAll<HTMLElement>(VIEWPORT)];
    const keyOf = (viewport: HTMLElement) => {
      const name = viewport.querySelector('[aria-label]')?.getAttribute('aria-label') ?? String(viewports().indexOf(viewport));
      return `${id}:${param ?? ''}:${name}`;
    };

    // Restore every scroll area once — those present now and those a module renders later (its
    // data arriving after the mount, e.g. the messages of a conversation).
    const restored = new WeakSet<HTMLElement>();
    const restore = () => {
      for (const viewport of viewports()) {
        if (restored.has(viewport)) continue;
        restored.add(viewport);
        const saved = memory.get(keyOf(viewport));
        if (saved !== undefined) viewport.scrollTop = saved;
      }
    };
    restore();
    const observer = new MutationObserver(restore);
    observer.observe(root, { childList: true, subtree: true });

    // `scroll` does not bubble: one capturing listener records every scroll area, present or future.
    const record = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.matches(VIEWPORT)) memory.set(keyOf(target), target.scrollTop);
    };
    root.addEventListener('scroll', record, { capture: true, passive: true });
    return () => {
      observer.disconnect();
      root.removeEventListener('scroll', record, { capture: true });
    };
  }, [workspace, id, param]);

  return (
    <div ref={ref} data-dockable-surface={id} className="contents">
      {children}
    </div>
  );
}
