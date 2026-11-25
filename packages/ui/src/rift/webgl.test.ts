import { describe, expect, it, vi } from 'vitest';
import { detectWebGL } from './webgl';
import { probeWebGL } from '../brand/rift/webgl';
import { autoQuality } from '../brand/rift/environment';

const canvasWith = (contexts: Record<string, unknown>) => () => ({
  getContext: ((id: string) => contexts[id] ?? null) as HTMLCanvasElement['getContext'],
});

describe('detectWebGL', () => {
  it('prefers WebGL2', () => {
    expect(detectWebGL(canvasWith({ webgl2: {}, webgl: {} }))).toEqual({ supported: true, version: 'webgl2' });
  });

  it('falls back to WebGL1', () => {
    expect(detectWebGL(canvasWith({ webgl: {} }))).toEqual({ supported: true, version: 'webgl' });
  });

  it('reports missing WebGL instead of throwing', () => {
    expect(detectWebGL(canvasWith({}))).toEqual({ supported: false, reason: 'WebGL context is not available' });
    expect(
      detectWebGL(() => {
        throw new Error('blocked by policy');
      }),
    ).toEqual({ supported: false, reason: 'blocked by policy' });
  });

  it('creates a DOM canvas by default', () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(detectWebGL().supported).toBe(false);
    expect(getContext).toHaveBeenCalledWith('webgl2');
    getContext.mockRestore();
  });
});

/** A fake WebGL context reporting the given renderer strings. */
const fakeContext = (renderer: string, unmasked?: string) => {
  const loseContext = vi.fn();
  const gl = {
    RENDERER: 0x1f01,
    getParameter: (p: number) => (p === 0x1f01 ? renderer : p === 0x9246 ? unmasked : null),
    getExtension: (name: string) =>
      name === 'WEBGL_lose_context' ? { loseContext } : name === 'WEBGL_debug_renderer_info' && unmasked ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : null,
  };
  return { canvas: () => ({ getContext: (id: string) => (id === 'webgl2' ? gl : null) }), loseContext };
};

describe('probeWebGL', () => {
  it('recognises software WebGL (SwiftShader, llvmpipe) behind a masked renderer and releases the probe context', () => {
    const swift = fakeContext('WebKit WebGL', 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)');
    expect(probeWebGL(swift.canvas)).toEqual({ supported: true, software: true });
    expect(swift.loseContext).toHaveBeenCalled();
    expect(probeWebGL(fakeContext('llvmpipe (LLVM 15.0.7, 256 bits)').canvas)).toEqual({ supported: true, software: true });
  });

  it('treats a hardware GPU as hardware, and missing WebGL as unsupported', () => {
    expect(probeWebGL(fakeContext('WebKit WebGL', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro)').canvas)).toEqual({ supported: true, software: false });
    expect(probeWebGL(() => ({ getContext: () => null }))).toEqual({ supported: false, software: false });
    expect(
      probeWebGL(() => {
        throw new Error('blocked');
      }),
    ).toEqual({ supported: false, software: false });
  });
});

describe('autoQuality', () => {
  it('always picks the cheapest scene on a software renderer', () => {
    expect(autoQuality(true)).toBe('low');
  });
});
