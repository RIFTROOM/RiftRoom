import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';
import type { RiftQualityLevel } from './types';

const REDUCED = '(prefers-reduced-motion: reduce)';

function subscribeReducedMotion(onChange: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const query = window.matchMedia(REDUCED);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Live `prefers-reduced-motion: reduce`. */
export function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(REDUCED).matches,
    () => false,
  );
}

/** True while the element is on screen and the tab is visible — the Rift renders only then. */
export function useIsActive(ref: RefObject<Element | null>) {
  const [onScreen, setOnScreen] = useState(true);
  const [pageVisible, setPageVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry?.isIntersecting ?? true));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  useEffect(() => {
    const update = () => setPageVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  return onScreen && pageVisible;
}


/**
 * `quality="auto"`: a cheaper scene on low-core or data-saving devices, and whenever WebGL is
 * rendered in software (no GPU: SwiftShader, llvmpipe) — there every pixel costs CPU time.
 */
export function autoQuality(softwareRenderer = false): RiftQualityLevel {
  if (softwareRenderer) return 'low';
  if (typeof navigator === 'undefined') return 'balanced';
  const cores = navigator.hardwareConcurrency ?? 4;
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  if (saveData || cores <= 2) return 'low';
  return cores <= 4 ? 'balanced' : 'high';
}
