import { useId, useMemo } from 'react';
import { cn } from '../../lib/utils';
import { RIFT_LAYERS, riftLayer, toPath, type RiftPoint } from './shape';

export interface RiftMarkProps {
  /** Accessible name; omit for a decorative mark (then it is hidden from assistive tech). */
  label?: string;
  className?: string;
}

/** The deeper tear that forms the dark interior of the glyph. */
const INNER_LAYER = 2;
/** The hero tear is wide; the glyph is stood up a little so it fills a square icon at 16 px. */
const MARK_STRETCH = 1.4;

/**
 * Brand mark: the front tear of the hero (same seed, smoothed for small sizes) with a deeper tear
 * cut out of it — a lit, unevenly thick torn band around darkness, legible from 16 to 64 px. Pure SVG.
 */
export function RiftMark({ label, className }: RiftMarkProps) {
  const id = useId().replace(/:/g, '');
  const { outer, inner, viewBox } = useMemo(() => {
    const stand = (points: RiftPoint[]) => points.map((p) => ({ x: p.x, y: p.y * MARK_STRETCH }));
    const outline = stand(riftLayer(0, RIFT_LAYERS, { segments: 64, detail: 0.4 }).points);
    const deeper = stand(riftLayer(INNER_LAYER, RIFT_LAYERS, { segments: 56, detail: 0.3 }).points);
    const xs = outline.map((p) => p.x);
    const ys = outline.map((p) => -p.y);
    const pad = 0.08;
    const minX = Math.min(...xs) - pad;
    const minY = Math.min(...ys) - pad;
    const width = Math.max(...xs) - Math.min(...xs) + pad * 2;
    const height = Math.max(...ys) - Math.min(...ys) + pad * 2;
    const side = Math.max(width, height);
    return {
      outer: toPath(outline, 3),
      inner: toPath(deeper, 3),
      // Square viewBox centred on the glyph.
      viewBox: `${(minX - (side - width) / 2).toFixed(3)} ${(minY - (side - height) / 2).toFixed(3)} ${side.toFixed(3)} ${side.toFixed(3)}`,
    };
  }, []);
  return (
    <svg
      viewBox={viewBox}
      data-slot="rift-mark"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn('size-6 shrink-0', className)}
    >
      <defs>
        <radialGradient id={`${id}-edge`} cx="0.5" cy="0.5" r="0.6">
          <stop offset="0.45" className="[stop-color:var(--rift-core)]" />
          <stop offset="0.75" className="[stop-color:var(--rift-glow)]" />
          <stop offset="1" className="[stop-color:var(--rift-bloom)]" />
        </radialGradient>
      </defs>
      <path d={outer} fill={`url(#${id}-edge)`} className="forced-colors:fill-[CanvasText]" />
      <path d={inner} className="fill-stage forced-colors:fill-[Canvas]" />
    </svg>
  );
}
