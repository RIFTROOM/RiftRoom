import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// Every surface is lazy: with all packages tested at once the first import alone can take longer than the default second.
configure({ asyncUtilTimeout: 5_000 });

// Radix Tooltip (Popper) measures its anchor with ResizeObserver, which jsdom does not implement.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub;

// Radix Menu (the post menu) uses pointer capture and scrollIntoView, which jsdom does not implement.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

afterEach(cleanup);
// The demo session lives in sessionStorage (MVP.md): every test starts without one.
afterEach(() => sessionStorage.clear());
