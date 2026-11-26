// React Three Fiber drives Three.js imperatively: the frame loop mutates scene objects, uniforms and
// the camera outside React by design, which the React-Compiler immutability rule cannot model.
/* oxlint-disable react/immutability */
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Canvas, useFrame, useThree, type ThreeElements } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RedFormat,
  RepeatWrapping,
  DoubleSide,
  Float32BufferAttribute,
  PlaneGeometry,
  ShaderMaterial,
  type Camera,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import type { RiftQualityLevel, RiftRenderInfo } from '../brand/rift/types';
import { CAMERA, RIFT_HERO_DETAIL, RIFT_HERO_LAYERS, RIFT_HERO_VARIATION, layerFrame, layerZ, perspectiveScale, riftLayers } from '../brand/rift/shape';
import { oklchToLinearSrgb, parseOklch } from '../tokens/contrast';
import { QUALITY, fovFor, parseFocus, pixelRatioFor, viewOffsetFor } from './frame';
import { abyssFragment, abyssVertex, fogFragment, fogVertex, sheetFragment, sheetVertex } from './shaders';
import { bakeNoise } from './noise';
import { buildSheets } from './sheets';

// Same augmentation as in RiftWebGLProbe.tsx: under npm `install-strategy=linked` the fiber package
// cannot reach @types/react, so <mesh> etc. are declared where 'react' resolves to this workspace.
declare module 'react' {
  namespace JSX {
    interface IntrinsicElements extends ThreeElements {}
  }
}

export type { RiftQualityLevel, RiftRenderInfo } from '../brand/rift/types';

export interface RiftFrameSample {
  width: number;
  height: number;
  /** RGBA, bottom-up rows (WebGL readPixels order). */
  pixels: Uint8Array;
}

export interface RiftHeroSceneProps {
  quality: RiftQualityLevel;
  /** false = one static frame (reduced motion / explicit opt-out). */
  animated: boolean;
  /** false when the Rift is off-screen or the tab is hidden: no frames are rendered. */
  active: boolean;
  onReady?: (info: RiftRenderInfo) => void;
  onContextLost?: () => void;
  /** Test hook: one frame read back right after rendering (no preserveDrawingBuffer needed). */
  onSample?: (frame: RiftFrameSample) => void;
}

/** Moment shown when the Rift is static (reduced motion): chosen for a balanced light distribution. */
const STATIC_TIME = 37;
const LOOK_AT_Z = -4;
/** Veils of mist between the sheets: depth (0 front … 1 far) and strength. */
const VEILS: readonly [number, number][] = [
  [0.3, 0.016],
  [0.5, 0.02],
  [0.7, 0.018],
  [0.88, 0.014],
];

/** Token colours (CSS oklch) → linear RGB for the shaders, so the Rift follows the design system. */
function tokenColour(name: string, fallback: [number, number, number]) {
  try {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const [r, g, b] = oklchToLinearSrgb(parseOklch(value));
    return new Color(r, g, b);
  } catch {
    return new Color(...fallback);
  }
}

function sheetGeometry(segments: number, radial: number) {
  const data = buildSheets(riftLayers(RIFT_HERO_LAYERS, { segments, detail: RIFT_HERO_DETAIL, variation: RIFT_HERO_VARIATION }), { radial });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
  geometry.setAttribute('aEdge', new BufferAttribute(data.edge, 1));
  geometry.setAttribute('aDepth', new BufferAttribute(data.depth, 1));
  geometry.setAttribute('aU', new BufferAttribute(data.u, 1));
  geometry.setAttribute('aCentre', new BufferAttribute(data.centre, 2));
  geometry.setAttribute('aLight', new BufferAttribute(data.light, 1));
  geometry.setIndex(new BufferAttribute(data.index, 1));
  geometry.computeVertexNormals();
  return geometry;
}

function RiftWorld({ quality, animated, active, onReady, onSample }: Omit<RiftHeroSceneProps, 'onContextLost'>) {
  const { invalidate, gl, scene, camera, clock, size } = useThree();
  const settings = QUALITY[quality];
  const mountedAt = useRef(0);
  const frames = useRef(0);
  const sampled = useRef(false);

  const assets = useMemo(() => {
    const core = tokenColour('--rift-core', [0.92, 0.98, 1]);
    const glow = tokenColour('--rift-glow', [0.25, 0.75, 0.85]);
    const bloom = tokenColour('--rift-bloom', [0.1, 0.45, 0.6]);
    const haze = tokenColour('--rift-haze', [0.02, 0.06, 0.065]);
    const time = { value: STATIC_TIME };
    const baked = bakeNoise();
    const noise = new DataTexture(baked.data, baked.size, baked.size, RedFormat);
    noise.wrapS = RepeatWrapping;
    noise.wrapT = RepeatWrapping;
    noise.magFilter = LinearFilter;
    noise.minFilter = LinearMipmapLinearFilter;
    noise.generateMipmaps = true;
    noise.needsUpdate = true;
    const noiseUniforms = { uNoise: { value: noise }, uNoiseScale: { value: 1 / baked.period } };

    const sheetMaterial = new ShaderMaterial({
      vertexShader: sheetVertex,
      fragmentShader: sheetFragment,
      side: DoubleSide,
      uniforms: {
        ...noiseUniforms,
        uTime: time,
        uDrift: { value: 1 },
        uBreath: { value: 1 },
        uCore: { value: core },
        uGlow: { value: glow },
        uBloom: { value: bloom },
        uHaze: { value: haze },
      },
    });
    // Every veil in one mesh (one draw call): quads at their depths, strength per vertex.
    const veils = new BufferGeometry();
    const positions: number[] = [];
    const uvs: number[] = [];
    const strength: number[] = [];
    const seeds: number[] = [];
    const index: number[] = [];
    VEILS.forEach(([depth, amount], k) => {
      const { centre, radius } = layerFrame(depth);
      const z = layerZ(depth) + 0.05;
      const scale = perspectiveScale(z);
      const hx = (radius.x * 1.25) / scale;
      const hy = (radius.y * 1.25) / scale;
      const cx = centre.x / scale;
      const cy = centre.y / scale;
      const base = k * 4;
      positions.push(cx - hx, cy - hy, z, cx + hx, cy - hy, z, cx - hx, cy + hy, z, cx + hx, cy + hy, z);
      uvs.push(0, 0, 1, 0, 0, 1, 1, 1);
      for (let i = 0; i < 4; i++) {
        strength.push(amount);
        seeds.push(k * 3.7);
      }
      index.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    });
    veils.setAttribute('position', new Float32BufferAttribute(positions, 3));
    veils.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
    veils.setAttribute('aStrength', new Float32BufferAttribute(strength, 1));
    veils.setAttribute('aSeed', new Float32BufferAttribute(seeds, 1));
    veils.setIndex(index);
    const veilMaterial = new ShaderMaterial({
      vertexShader: fogVertex,
      fragmentShader: fogFragment,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { ...noiseUniforms, uTime: time, uColour: { value: glow } },
    });

    // The bottom of the abyss, behind the farthest sheet (only visible through its hole).
    const far = layerFrame(1);
    const abyssZ = layerZ(1) - 3;
    const abyssScale = perspectiveScale(abyssZ);
    const abyss = {
      geometry: new PlaneGeometry((far.radius.x * 5) / abyssScale, (far.radius.y * 5) / abyssScale),
      material: new ShaderMaterial({
        vertexShader: abyssVertex,
        fragmentShader: abyssFragment,
        uniforms: { ...noiseUniforms, uTime: time, uHaze: { value: haze }, uBloom: { value: bloom } },
      }),
      position: [far.centre.x / abyssScale, far.centre.y / abyssScale, abyssZ] as [number, number, number],
    };

    return {
      time,
      noise,
      sheets: { geometry: sheetGeometry(settings.segments, settings.radial), material: sheetMaterial },
      abyss,
      veils: { geometry: veils, material: veilMaterial },
    };
  }, [settings.segments, settings.radial]);

  useEffect(() => {
    mountedAt.current = performance.now();
  }, []);

  // Free GPU resources on unmount / quality change (R3F disposes the renderer itself).
  useEffect(
    () => () => {
      for (const part of [assets.sheets, assets.abyss, assets.veils]) {
        part.geometry.dispose();
        part.material.dispose();
      }
      assets.noise.dispose();
    },
    [assets],
  );

  // Resize: keep the whole tear readable on narrow frames and centre the abyss where the frame asks
  // (--rift-focus-x / -y, e.g. the middle of the Workspace Stage) — a screen-space view offset.
  useEffect(() => {
    const perspective = camera as PerspectiveCamera;
    const style = getComputedStyle(gl.domElement);
    const focus = { x: parseFocus(style.getPropertyValue('--rift-focus-x')), y: parseFocus(style.getPropertyValue('--rift-focus-y')) };
    const offset = viewOffsetFor(size.width, size.height, focus);
    perspective.fov = fovFor(size.width / Math.max(1, size.height));
    if (offset.x === 0 && offset.y === 0) perspective.clearViewOffset();
    else perspective.setViewOffset(size.width, size.height, offset.x, offset.y, size.width, size.height);
    perspective.updateProjectionMatrix();
    invalidate();
  }, [camera, gl, size.width, size.height, invalidate]);

  // Frame driver: throttled to `fps` while animated and visible; otherwise frames on demand only.
  useEffect(() => {
    if (!active) return;
    if (!animated) {
      invalidate();
      return;
    }
    let raf = 0;
    let last = 0;
    const interval = 1000 / settings.fps;
    const tick = (now: number) => {
      if (now - last >= interval) {
        last = now;
        invalidate();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, animated, invalidate, settings.fps]);

  // Test hook: read the frame right after it is drawn.
  useEffect(() => {
    if (!onSample) return;
    const previous = scene.onAfterRender;
    scene.onAfterRender = (renderer: WebGLRenderer, _scene: Scene, _camera: Camera) => {
      if (sampled.current || frames.current < 2) return;
      sampled.current = true;
      const context = renderer.getContext();
      const width = context.drawingBufferWidth;
      const height = context.drawingBufferHeight;
      const pixels = new Uint8Array(width * height * 4);
      context.readPixels(0, 0, width, height, context.RGBA, context.UNSIGNED_BYTE, pixels);
      onSample({ width, height, pixels });
    };
    invalidate();
    return () => {
      scene.onAfterRender = previous;
    };
  }, [onSample, scene, invalidate]);

  useFrame(() => {
    const t = animated ? clock.elapsedTime : STATIC_TIME;
    assets.time.value = t;
    const uniforms = assets.sheets.material.uniforms;
    uniforms.uDrift!.value = animated ? 1 : 0;
    // Very restrained breathing of the light (±4 %).
    uniforms.uBreath!.value = 1 + (animated ? 0.04 * Math.sin(t * 0.33) : 0);
    // Very slow parallax: the sheets at different depths slide against each other.
    camera.position.x = animated ? 0.11 * Math.sin(t * 0.05) : 0;
    camera.position.y = animated ? 0.06 * Math.sin(t * 0.041 + 1.3) : 0;
    camera.lookAt(0, 0, LOOK_AT_Z);

    frames.current += 1;
    // Static mode draws two frames: the first compiles shaders and warms up, the second is measured.
    if (frames.current < 2) invalidate();
    if (frames.current === 2 && onReady) {
      onReady({
        drawCalls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        initMs: Math.round(performance.now() - mountedAt.current),
        webgl2: gl.capabilities.isWebGL2,
        dpr: gl.getPixelRatio(),
      });
    }
    if (frames.current === 2 && onSample) invalidate();
  });

  return (
    <>
      {/* Opaque front to back (early-z), then the abyss behind everything, then the additive veils. */}
      <mesh geometry={assets.sheets.geometry} material={assets.sheets.material} renderOrder={0} />
      <mesh geometry={assets.abyss.geometry} material={assets.abyss.material} position={assets.abyss.position} renderOrder={1} />
      <mesh geometry={assets.veils.geometry} material={assets.veils.material} renderOrder={2} />
    </>
  );
}

/** Size of an element in CSS px, kept current (the canvas fills its container). */
function useElementSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => setSize((previous) => (previous.width === element.clientWidth && previous.height === element.clientHeight ? previous : { width: element.clientWidth, height: element.clientHeight }));
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

/**
 * The Infinite Rift hero (Stage 4 PR D2.5): a perspective view down a tunnel of torn, smoky sheets of
 * reality into a teal-lit abyss. Three draw calls — every sheet in one mesh, the abyss, the veils of
 * mist. Rendered on demand (≤ 30 fps while animated, two frames when static), paused while inactive;
 * the pixel ratio follows a per-tier pixel budget, so a full-screen background stays cheap.
 * Lazy-loaded by <Rift variant="hero"> — never import it from the main entry.
 */
export default function RiftHeroScene({ quality, animated, active, onReady, onContextLost, onSample }: RiftHeroSceneProps) {
  const settings = QUALITY[quality];
  const containerRef = useRef<HTMLDivElement>(null);
  const { width, height } = useElementSize(containerRef);
  // Adaptive quality: if the device cannot keep up, render fewer pixels.
  const [decline, setDecline] = useState(1);
  const deviceDpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  const dpr = pixelRatioFor(width, height, deviceDpr, settings, decline);
  return (
    <div ref={containerRef} className="pointer-events-none absolute inset-0">
      <Canvas
        flat
        dpr={dpr}
        frameloop="demand"
        // A decorative background: with an external event source R3F sets its own wrapper to
        // pointer-events: none, and the source (our container) takes none either — nothing is hit.
        eventSource={containerRef as RefObject<HTMLElement>}
        gl={{ antialias: settings.antialias, alpha: false, stencil: false, powerPreference: 'high-performance' }}
        camera={{ fov: CAMERA.fov, near: 0.1, far: 60, position: [0, 0, CAMERA.distance] }}
        onCreated={({ gl, camera }) => {
          gl.setClearColor('#000000', 1);
          camera.lookAt(0, 0, LOOK_AT_Z);
          gl.domElement.addEventListener('webglcontextlost', (event: Event) => {
            event.preventDefault();
            onContextLost?.();
          });
        }}
      >
        <PerformanceMonitor onDecline={() => setDecline((value) => Math.max(0.5, value * 0.75))} />
        <RiftWorld quality={quality} animated={animated} active={active} onReady={onReady} onSample={onSample} />
      </Canvas>
    </div>
  );
}
