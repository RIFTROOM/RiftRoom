import { useId, useMemo } from 'react';
import { cn } from '../../lib/utils';
import { FRAME_HALF, RIFT_HERO_DETAIL, RIFT_HERO_LAYERS, RIFT_HERO_VARIATION, RIFT_LAYERS, edgeLight, riftLayers, toPath, toPolyline, type RiftPoint } from './shape';

export interface RiftLayeredProps {
  /** `hero` frames the scene like the 3D camera; `compact` is a self-contained glyph of the whole tear. */
  size: 'hero' | 'compact';
  animated: boolean;
  className?: string;
}

/** Stretches of each edge drawn separately, so the light along a torn edge is uneven (as in 3D). */
const ARCS = 14;
/** Only the front sheets get a blurred glow; deeper ones are small and dim, plain strokes suffice. */
const BLURRED = 3;
/** Widths of the stacked spill strokes, × hole size. */
const SPILL = [0.44, 0.28, 0.16, 0.08];
/** Aspect below which the 3D camera widens its view; the 2.5D framing matches it. */
const FRAME_ASPECT = 1.3;
const SHEET = 'M-30 -30H30V30H-30Z';

function arcs(points: readonly RiftPoint[]) {
  const n = points.length;
  const per = Math.ceil(n / ARCS);
  return Array.from({ length: ARCS }, (_arc, a) => {
    const from = a * per;
    // One point of overlap with the next stretch, so the edge stays continuous.
    const stretch = Array.from({ length: per + 1 }, (_point, i) => points[(from + i) % n] as RiftPoint);
    return { d: toPolyline(stretch, 3), u: (from + per / 2) / n };
  });
}

/**
 * 2.5D Infinite Rift (prototype A, WebGL fallback, compact variant): the same torn sheets as the 3D
 * scene, in the same frame units, stacked as SVG from the abyss outwards. Each sheet is black with a
 * hole; the cold light lies on the sheet along its torn edge, so deeper edges are seen through the
 * holes in front of them. No Three.js, no canvas. Colours come from the --rift-* tokens.
 */
export function RiftLayered({ size, animated, className }: RiftLayeredProps) {
  const id = useId().replace(/:/g, '');
  const hero = size === 'hero';
  const { layers, viewBox, abyss } = useMemo(() => {
    // The hero matches the 3D scene's sheets (same count, same soft tears); the compact glyph keeps
    // the brand silhouette.
    const sheets = hero
      ? riftLayers(RIFT_HERO_LAYERS, { segments: 120, detail: RIFT_HERO_DETAIL, variation: RIFT_HERO_VARIATION })
      : riftLayers(RIFT_LAYERS, { segments: 72, detail: 0.6 });
    const prepared = sheets.map((layer) => ({
      depth: layer.depth,
      centre: layer.centre,
      size: layer.radius.y,
      hole: toPath(layer.points, 3),
      arcs: arcs(layer.points),
    }));
    if (hero) {
      // Same vertical framing as the 3D camera; on wider Stages the sheets simply continue sideways.
      const halfW = FRAME_HALF * FRAME_ASPECT;
      return { layers: prepared, viewBox: `${-halfW} ${-FRAME_HALF} ${halfW * 2} ${FRAME_HALF * 2}`, abyss: prepared.at(-1) };
    }
    // Compact: the whole front tear, tightly framed.
    const front = sheets[0]?.points ?? [];
    const xs = front.map((p) => p.x);
    const ys = front.map((p) => -p.y);
    const pad = 0.12;
    const minX = Math.min(...xs) - pad;
    const minY = Math.min(...ys) - pad;
    return {
      layers: prepared,
      viewBox: `${minX.toFixed(3)} ${minY.toFixed(3)} ${(Math.max(...xs) + pad - minX).toFixed(3)} ${(Math.max(...ys) + pad - minY).toFixed(3)}`,
      abyss: undefined,
    };
  }, [hero]);

  const back = layers.toReversed();
  // A few dozen pixels wide, the compact glyph needs stronger light to read; the hero keeps its balance.
  const boost = hero ? 1.6 : 1.9;
  return (
    <svg
      viewBox={viewBox}
      data-slot="rift-layered"
      preserveAspectRatio="xMidYMid meet"
      className={cn('size-full', hero && 'overflow-visible', className)}
      // The hero centres its abyss where the frame asks (--rift-focus-x / -y), like the 3D camera; the
      // sheets run far beyond the box, so the shifted picture still fills the frame.
      style={hero ? { translate: 'calc((var(--rift-focus-x, 0.5) - 0.5) * 100%) calc((var(--rift-focus-y, 0.5) - 0.5) * 100%)' } : undefined}
    >
      <defs>
        {abyss && (
          // The bottom of the abyss: a deep teal glow behind every sheet (only seen through the holes).
          <radialGradient id={`${id}-abyss`} gradientUnits="userSpaceOnUse" cx={abyss.centre.x} cy={-abyss.centre.y} r={abyss.size * 3}>
            <stop offset="0" className="[stop-color:var(--rift-haze)]" stopOpacity={0.75} />
            <stop offset="0.45" className="[stop-color:var(--rift-haze)]" stopOpacity={0.25} />
            <stop offset="1" className="[stop-color:var(--rift-haze)]" stopOpacity={0} />
          </radialGradient>
        )}
        {layers.map((layer, k) => (
          <g key={k}>
            <clipPath id={`${id}-sheet-${k}`}>
              <path d={SHEET + layer.hole} clipRule="evenodd" />
            </clipPath>
            {k < BLURRED && (
              // Tight region: blur cost grows with the filtered area (CPU raster without a GPU).
              <filter id={`${id}-glow-${k}`} x="-8%" y="-8%" width="116%" height="116%">
                <feGaussianBlur stdDeviation={0.02 * layer.size} />
              </filter>
            )}
          </g>
        ))}
      </defs>
      {abyss && <rect x={-30} y={-30} width={60} height={60} fill={`url(#${id}-abyss)`} />}
      {/* From the abyss outwards: each sheet covers everything behind it except what shows through its tear. */}
      {back.map((layer) => {
        const k = layers.indexOf(layer);
        const fade = 1 - 0.72 * layer.depth ** 0.85;
        return (
          <g key={k} clipPath={`url(#${id}-sheet-${k})`}>
            <path d={SHEET + layer.hole} fillRule="evenodd" className="fill-stage" />
            {hero && (
              // Atmosphere: the farther the sheet, the more teal haze lies on it (depth, not black cut-outs).
              <path d={SHEET + layer.hole} fillRule="evenodd" className="fill-rift-haze" fillOpacity={0.02 + 0.16 * layer.depth ** 1.4} />
            )}
            <g className={cn(animated && 'animate-rift-breathe')} opacity={fade}>
              {/* Light spilling onto the sheet: stacked plain strokes (half of each is clipped away by the
                  sheet), a cheap stepped falloff instead of a large blur. */}
              {SPILL.map((band) => (
                <path
                  key={band}
                  d={layer.hole}
                  className="fill-none stroke-rift-bloom"
                  strokeLinejoin="round"
                  strokeWidth={band * layer.size}
                  strokeOpacity={hero ? 0.03 : 0.05}
                />
              ))}
              <g filter={k < BLURRED ? `url(#${id}-glow-${k})` : undefined}>
                {layer.arcs.map((arc, a) => (
                  <path
                    key={a}
                    d={arc.d}
                    className="fill-none stroke-rift-glow"
                    strokeLinecap="round"
                    strokeWidth={(k < BLURRED ? 0.09 : 0.05) * layer.size}
                    strokeOpacity={Math.min(1, boost * ((k < BLURRED ? 0.03 : 0.015) + (k < BLURRED ? 0.5 : 0.3) * edgeLight(arc.u, layer.depth) ** 2))}
                  />
                ))}
              </g>
              {layer.arcs.map((arc, a) => (
                <path
                  key={a}
                  d={arc.d}
                  className="fill-none stroke-rift-core"
                  strokeLinecap="round"
                  strokeWidth={(hero ? 0.014 : 0.03) * layer.size}
                  strokeOpacity={Math.min(hero ? 0.82 : 1, boost * (0.04 + (hero ? 0.72 : 0.85) * edgeLight(arc.u, layer.depth) ** 1.6))}
                />
              ))}
            </g>
          </g>
        );
      })}
    </svg>
  );
}
