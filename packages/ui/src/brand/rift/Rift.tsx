import { Component, lazy, Suspense, useMemo, useRef, useState, type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { autoQuality, useIsActive, usePrefersReducedMotion } from './environment';
import { RiftLayered } from './RiftLayered';
import { RiftMark } from './RiftMark';
import type { RiftQualityLevel, RiftRenderInfo } from './types';
import { probeWebGL } from './webgl';

// The only bridge to Three.js: a dynamic import, so the 3D stack lands in its own chunk and is
// fetched only when a hero Rift is actually rendered with WebGL available.
const RiftHeroScene = lazy(() => import('../../rift/RiftHeroScene'));

export type RiftVariant = 'hero' | 'compact' | 'mark';
export type RiftQuality = 'auto' | RiftQualityLevel;

export interface RiftProps {
  /** hero — the empty Workspace Stage; compact — Auth screens; mark — brand symbol. */
  variant?: RiftVariant;
  /** Hero only. `auto` picks a cheaper scene on low-power devices. */
  quality?: RiftQuality;
  /** Slow atmospheric motion. Always off with prefers-reduced-motion. */
  animated?: boolean;
  /** Hero / compact are decorative by default (aria-hidden). A mark with `label` is an image. */
  decorative?: boolean;
  /** Accessible name when not decorative (e.g. "RIFTROOM"). */
  label?: string;
  /** Hero only: `svg` forces the 2.5D renderer (no WebGL). */
  renderer?: 'auto' | 'svg';
  /** Hero only: WebGL render metrics after the first frames (diagnostics, performance tests). */
  onRenderInfo?: (info: RiftRenderInfo) => void;
  className?: string;
}

/** Any failure inside the lazy 3D chunk (load error, shader error) falls back to the 2.5D Rift. */
class SceneBoundary extends Component<{ fallback: ReactNode; onError: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onError();
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function RiftHero({
  quality = 'auto',
  animated,
  renderer = 'auto',
  onRenderInfo,
}: Required<Pick<RiftProps, 'animated'>> & Pick<RiftProps, 'quality' | 'renderer' | 'onRenderInfo'>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const active = useIsActive(containerRef);
  const probe = useMemo(() => (renderer === 'svg' ? { supported: false, software: false } : probeWebGL()), [renderer]);
  const webgl = probe.supported;
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const level = quality === 'auto' ? autoQuality(probe.software) : quality;
  const useWebGL = webgl && !failed;

  const fallback = <RiftLayered size="hero" animated={animated} />;

  return (
    <div
      ref={containerRef}
      data-slot="rift"
      data-rift-variant="hero"
      data-rift-renderer={useWebGL ? 'webgl' : 'svg'}
      data-rift-status={useWebGL ? (ready ? 'ready' : 'loading') : 'fallback'}
      data-rift-animated={animated ? 'true' : 'false'}
      data-rift-active={active ? 'true' : 'false'}
      className="relative flex size-full items-center justify-center overflow-hidden bg-stage forced-colors:hidden"
    >
      {useWebGL ? (
        <SceneBoundary fallback={fallback} onError={() => setFailed(true)}>
          <Suspense fallback={fallback}>
            <RiftHeroScene
              quality={level}
              animated={animated}
              active={active}
              onContextLost={() => setFailed(true)}
              onReady={(info) => {
                setReady(true);
                onRenderInfo?.(info);
              }}
            />
          </Suspense>
        </SceneBoundary>
      ) : (
        fallback
      )}
    </div>
  );
}

/**
 * Infinite Rift — RIFTROOM's brand element (DESIGN §3). One silhouette, three variants:
 * `hero` is a real 3D abyss (lazy WebGL, 2.5D fallback), `compact` and `mark` are lightweight SVG.
 */
export function Rift({
  variant = 'hero',
  quality,
  animated = true,
  decorative = true,
  label,
  renderer,
  onRenderInfo,
  className,
}: RiftProps) {
  const reducedMotion = usePrefersReducedMotion();
  const moving = animated && !reducedMotion;

  if (variant === 'mark') {
    return <RiftMark label={decorative ? undefined : label} className={className} />;
  }

  const hidden = decorative || !label;
  return (
    <div
      className={cn(variant === 'hero' ? 'size-full' : 'h-24 w-40', className)}
      aria-hidden={hidden ? true : undefined}
      role={hidden ? undefined : 'img'}
      aria-label={hidden ? undefined : label}
    >
      {variant === 'hero' ? (
        <RiftHero quality={quality} animated={moving} renderer={renderer} onRenderInfo={onRenderInfo} />
      ) : (
        <div data-slot="rift" data-rift-variant="compact" data-rift-renderer="svg" data-rift-animated={moving ? 'true' : 'false'} className="size-full forced-colors:hidden">
          <RiftLayered size="compact" animated={moving} />
        </div>
      )}
    </div>
  );
}
