import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Radix Tooltip (Popper) measures its anchor with ResizeObserver, which jsdom does not implement.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub;

// jsdom has no WebGL: the Rift probes it and falls back to the 2.5D SVG. Silence jsdom's
// "not implemented" noise by answering `null`, like a browser without WebGL would.
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;

// Radix Menu (the post menu) uses pointer capture and scrollIntoView, which jsdom does not implement.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

afterEach(cleanup);
// The demo session lives in sessionStorage (MVP.md): every test starts without one.
afterEach(() => sessionStorage.clear());
