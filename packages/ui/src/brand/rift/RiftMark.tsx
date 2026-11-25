import { useId, useMemo } from 'react';
import { cn } from '../../lib/utils';
import { riftOutline, toPath } from './shape';

const MARK_SQUASH = 0.5;

export interface RiftMarkProps {
  /** Accessible name; omit for a decorative mark (then it is hidden from assistive tech). */
  label?: string;
  className?: string;
}

/**
 * Brand mark: the opening of the hero (same seed, smoothed for small sizes) with the dark throat
 * inside, so it reads as "a tear with depth" from 16 to 64 px. Pure SVG.
 */
export function RiftMark({ label, className }: RiftMarkProps) {
  const id = useId().replace(/:/g, '');
  const { outer, inner, viewBox } = useMemo(() => {
    // Same contour as the hero, vertically condensed so the glyph stays legible at 16 px.
    const squash = (points: ReturnType<typeof riftOutline>) => points.map((p) => ({ x: p.x, y: p.y * MARK_SQUASH }));
    const outline = squash(riftOutline({ segments: 36, detail: 0.25 }));
    const throat = squash(riftOutline({ segments: 30, detail: 0.15, depth: 0.5 }));
    const xs = outline.map((p) => p.x);
    const ys = outline.map((p) => -p.y);
    const pad = 0.06;
    const minX = Math.min(...xs) - pad;
    const minY = Math.min(...ys) - pad;
    const width = Math.max(...xs) - Math.min(...xs) + pad * 2;
    const height = Math.max(...ys) - Math.min(...ys) + pad * 2;
    const side = Math.max(width, height);
    return {
      outer: toPath(outline, 3),
      inner: toPath(throat, 3),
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
        <linearGradient id={`${id}-edge`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="[stop-color:var(--rift-core)]" />
          <stop offset="0.55" className="[stop-color:var(--rift-glow)]" />
          <stop offset="1" className="[stop-color:var(--rift-bloom)]" />
        </linearGradient>
      </defs>
      <path d={outer} fill={`url(#${id}-edge)`} className="forced-colors:fill-[CanvasText]" />
      <path d={inner} className="fill-stage forced-colors:fill-[Canvas]" />
    </svg>
  );
}
