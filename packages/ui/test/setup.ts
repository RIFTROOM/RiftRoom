import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Radix Tooltip (Popper) measures its anchor with ResizeObserver, which jsdom does not implement.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub;

afterEach(cleanup);
