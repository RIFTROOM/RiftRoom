import { describe, expect, it, vi } from 'vitest';
import { detectWebGL } from './webgl';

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
