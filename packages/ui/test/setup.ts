import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Radix Tooltip (Popper) measures its anchor with ResizeObserver, which jsdom does not implement.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub;

// Radix Slider / Menu use pointer capture and scrollIntoView, which jsdom does not implement.
// (Guarded: token and package tests run in the node environment without a DOM.)
if (typeof Element !== 'undefined') {
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.scrollIntoView ??= () => {};
}

afterEach(cleanup);
