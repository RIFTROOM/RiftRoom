import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { autoQuality, useIsActive, usePrefersReducedMotion } from './environment';
import { RiftLayered } from './RiftLayered';
import { RiftMark } from './RiftMark';
import type { RiftQualityLevel, RiftRenderInfo } from './types';
import { probeWebGLAsync, type WebGLProbe } from './webgl';

// The only bridge to Three.js: a dynamic import, so the 3D stack lands in its own chunk and is
// fetched only when a hero Rift is actually rendered with WebGL available.
const RiftHeroScene = lazy(() => import('../../rift/RiftHeroScene'));

export type RiftVariant = 'hero' | 'compact' | 'mark';
export type RiftQuality = 'auto' | RiftQualityLevel;

export interface RiftProps {
  /** hero — the full-screen Workspace background; compact — Auth screens; mark — brand symbol. */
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

const NO_WEBGL: WebGLProbe = { supported: false, software: false };
const EXPLICIT_WEBGL: WebGLProbe = { supported: true, software: false };

/**
 * Probes WebGL without blocking rendering: asynchronously, off the main thread where possible, once
 * per page (see probeWebGLAsync). On software renderers a probe context alone costs seconds.
 * Until the probe answers, the 2.5D Rift is shown (status `probing`).
 */
function useDeferredWebGLProbe(skip: boolean): WebGLProbe | null {
  const [probe, setProbe] = useState<WebGLProbe | null>(null);
  useEffect(() => {
    if (skip) return;
    let cancelled = false;
    void probeWebGLAsync().then((result) => {
      if (!cancelled) setProbe(result);
    });
    return () => {
      cancelled = true;
    };
  }, [skip]);
  return probe;
}

function RiftHero({
  quality = 'auto',
  animated: requestedAnimation,
  renderer = 'auto',
  onRenderInfo,
}: Required<Pick<RiftProps, 'animated'>> & Pick<RiftProps, 'quality' | 'renderer' | 'onRenderInfo'>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const active = useIsActive(containerRef);
  // Only quality="auto" needs to know the renderer (to choose 2.5D on software WebGL). An explicit
  // quality asks for the 3D scene directly — no probe to wait for; if WebGL is missing or a context
  // cannot be created, the scene's error boundary falls back to 2.5D.
  const probed = useDeferredWebGLProbe(renderer === 'svg' || quality !== 'auto');
  const probe: WebGLProbe | null = renderer === 'svg' ? NO_WEBGL : quality !== 'auto' ? EXPLICIT_WEBGL : probed;
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const level = quality === 'auto' ? autoQuality(probe?.software ?? false) : quality;
  // Software WebGL (no GPU — SwiftShader, llvmpipe) renders on the CPU: creating a context alone costs
  // ~1.3 s and the 3D scene ~2.6 s more, every animated frame stalls the main thread (measured under
  // SwiftShader). With `quality="auto"` such devices get the 2.5D Rift — same silhouette — and no 3D
  // chunk; an explicit quality still requests the 3D scene.
  const softwareAuto = quality === 'auto' && probe?.software === true;
  const useWebGL = probe !== null && probe.supported && !failed && !softwareAuto;
  // Motion starts only once the renderer is known to be hardware (or WebGL is absent): while probing
  // — seconds on a software renderer — the breathing 2.5D layers would be re-rasterised on the CPU
  // every frame (measured: ~117 ms frames under SwiftShader).
  const animated = requestedAnimation && probe !== null && !probe.software;
  const status = probe === null ? 'probing' : useWebGL ? (ready ? 'ready' : 'loading') : 'fallback';

  // The full-screen 2.5D fallback never animates: re-rasterising a viewport of layered SVG every frame
  // is exactly what a device without (fast) WebGL cannot afford, and nothing tells us it could.
  const fallback = <RiftLayered size="hero" animated={false} />;

  return (
    <div
      ref={containerRef}
      data-slot="rift"
      data-rift-variant="hero"
      data-rift-renderer={useWebGL ? 'webgl' : 'svg'}
      data-rift-status={status}
      data-rift-probe={renderer === 'svg' ? 'none' : quality !== 'auto' ? 'explicit' : (probe?.source ?? 'pending')}
      data-rift-animated={animated && useWebGL ? 'true' : 'false'}
      data-rift-tier={useWebGL ? level : 'static'}
      data-rift-active={active ? 'true' : 'false'}
      className="pointer-events-none relative flex size-full items-center justify-center overflow-hidden bg-stage forced-colors:hidden"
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
      {/* Vignette and a readability scrim under the header — CSS only, drawn once. */}
      <div data-slot="rift-vignette" className="rift-vignette absolute inset-0" />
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
