import { lazy, type ComponentType } from 'react';

/**
 * A code-split component that renders synchronously once its chunk is loaded. A plain React.lazy
 * suspends on its FIRST render even when the module is already there, and React then holds the
 * reveal back (~300 ms fallback throttling) — measured on the first Chat open in the app shell. The
 * Workspace route preloads every surface together with its view, so by the time a surface first
 * renders its module is usually in memory: use it directly; React.lazy remains the fallback.
 */
export function preloadable<M, P extends object>(load: () => Promise<M>, pick: (module: M) => ComponentType<P>) {
  let loaded: ComponentType<P> | undefined;
  const Lazy = lazy(() => load().then((module) => ({ default: pick(module) })));
  function Preloadable(props: P) {
    const Component = loaded ?? Lazy;
    return <Component {...props} />;
  }
  const preload = () =>
    load().then((module) => {
      loaded = pick(module);
    });
  return { Component: Preloadable, preload };
}
