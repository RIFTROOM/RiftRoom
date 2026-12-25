import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Where the element is in the list, whatever is moving between them: an animated ancestor counts as an offsetParent too. */
function placeIn(list: HTMLElement, link: HTMLElement): Box {
  let [x, y] = [0, 0];
  for (let node: Element | null = link; node instanceof HTMLElement && node !== list; node = node.offsetParent) {
    x += node.offsetLeft;
    y += node.offsetTop;
  }
  return { x, y, width: link.offsetWidth, height: link.offsetHeight };
}

/**
 * The plate under the open section: it slides from the previous one. Put it first into a positioned list; it finds the link
 * with `aria-current="page"` there, again with every render of the list. Decorative — the state itself is on the link.
 */
export function ActivePlate({ className }: { className?: string }) {
  const plate = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState<Box | null>(null);
  // The first place is taken at once; only a later one is slid to.
  const [slides, setSlides] = useState(false);

  const place = useCallback(() => {
    const list = plate.current?.parentElement;
    const link = list?.querySelector<HTMLElement>('[aria-current="page"]');
    const next = list && link ? placeIn(list, link) : null;
    setBox((now) => (now && next && now.x === next.x && now.y === next.y && now.width === next.width && now.height === next.height ? now : next));
  }, []);
  useLayoutEffect(place);

  // The sidebar turns into a rail or tabs with the width of the window.
  useLayoutEffect(() => {
    const list = plate.current?.parentElement;
    if (!list) return;
    const resized = new ResizeObserver(place);
    resized.observe(list);
    return () => resized.disconnect();
  }, [place]);

  const placed = box !== null;
  useLayoutEffect(() => {
    if (!placed) return;
    const frame = requestAnimationFrame(() => setSlides(true));
    return () => cancelAnimationFrame(frame);
  }, [placed]);

  return (
    <span
      ref={plate}
      aria-hidden="true"
      data-slot="active-plate"
      data-motion="nested"
      style={box ? { translate: `${box.x}px ${box.y}px`, width: box.width, height: box.height } : { opacity: 0 }}
      className={cn('pointer-events-none absolute top-0 left-0 rounded-[11px] bg-glass-active', slides && 'transition-[translate,width,height,opacity] duration-(--rr-duration-layout) ease-out', className)}
    />
  );
}
