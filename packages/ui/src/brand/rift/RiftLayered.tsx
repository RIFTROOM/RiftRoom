import { useId, useMemo } from 'react';
import { cn } from '../../lib/utils';
import { FRAME_HEIGHT, projectRing, riftRings, toPath } from './shape';

export interface RiftLayeredProps {
  /** `hero` fills the height of its container like the 3D camera; `compact` is a self-contained glyph. */
  size: 'hero' | 'compact';
  animated: boolean;
  className?: string;
}

const LAYERS = 9;

/**
 * 2.5D Infinite Rift (prototype A, WebGL fallback, compact variant): the same rings as the 3D
 * scene, projected with the same camera and stacked as SVG layers that darken towards the throat.
 * No Three.js, no canvas. Colours come from the --rift-* tokens via Tailwind classes.
 */
export function RiftLayered({ size, animated, className }: RiftLayeredProps) {
  const id = useId().replace(/:/g, '');
  const { paths, viewBox } = useMemo(() => {
    const rings = riftRings(LAYERS, { segments: size === 'hero' ? 96 : 56, detail: size === 'hero' ? 1 : 0.6 });
    const projected = rings.map((ring) => projectRing(ring));
    const halfH = size === 'hero' ? FRAME_HEIGHT / 2 : 1.32;
    // Hero: the vertical framing matches the 3D camera; the halo may run past the sides.
    const halfW = size === 'hero' ? 1.1 : 0.95;
    return {
      paths: projected.map((points) => toPath(points, 3)),
      viewBox: `${-halfW} ${-halfH} ${halfW * 2} ${halfH * 2}`,
    };
  }, [size]);

  const opening = paths[0] as string;
  const blur = size === 'hero' ? 1 : 0.6;

  return (
    <svg
      viewBox={viewBox}
      data-slot="rift-layered"
      className={cn('overflow-visible', size === 'hero' ? 'h-full w-auto max-w-none' : 'size-full', className)}
    >
      <defs>
        <filter id={`${id}-halo`} x="-100%" y="-30%" width="300%" height="160%">
          <feGaussianBlur stdDeviation={0.16 * blur} />
        </filter>
        <filter id={`${id}-bloom`} x="-150%" y="-40%" width="400%" height="180%">
          <feGaussianBlur stdDeviation={0.42 * blur} />
        </filter>
        <filter id={`${id}-depth`} x="-20%" y="-10%" width="140%" height="120%">
          <feGaussianBlur stdDeviation={0.035 * blur} />
        </filter>
      </defs>

      {/* Light spilling from the tear onto the black surface. */}
      <g className={cn(animated && 'animate-rift-breathe')}>
        <path d={opening} className="fill-none stroke-rift-bloom" strokeWidth={0.55} strokeOpacity={0.16} filter={`url(#${id}-bloom)`} />
        <path d={opening} className="fill-none stroke-rift-glow" strokeWidth={0.18} strokeOpacity={0.35} filter={`url(#${id}-halo)`} />
      </g>

      {/* Walls receding into the abyss: each deeper ring is darker; the throat is black. */}
      <g filter={`url(#${id}-depth)`}>
        {paths.map((d, k) => {
          const t = k / (paths.length - 1);
          if (k === 0) return <path key={k} d={d} className="fill-rift-glow" fillOpacity={0.55} />;
          // Opaque black underlay first, so each deeper band is "colour over darkness", never over the brighter band.
          return (
            <g key={k}>
              <path d={d} className="fill-stage" />
              {t <= 0.5 && (
                <path d={d} className={k < 2 ? 'fill-rift-glow' : 'fill-rift-bloom'} fillOpacity={0.4 * (1 - t / 0.5) ** 2.2} />
              )}
            </g>
          );
        })}
      </g>

      {/* The torn edge itself. */}
      <path d={opening} className="fill-none stroke-rift-core" strokeWidth={size === 'hero' ? 0.006 : 0.014} strokeOpacity={0.55} />
    </svg>
  );
}
