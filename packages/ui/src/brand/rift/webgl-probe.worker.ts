// Runs the WebGL probe off the main thread (OffscreenCanvas). On software renderers creating a
// context takes seconds; here it can never freeze the page.
import { probeWebGL } from './webgl';

self.addEventListener('message', () => {
  const result =
    typeof OffscreenCanvas === 'function' ? probeWebGL(() => new OffscreenCanvas(1, 1)) : { supported: false, software: false, unavailable: true };
  // Worker scope: the second argument is the transfer list (there is no targetOrigin in a worker).
  (self as unknown as { postMessage(message: unknown, transfer: Transferable[]): void }).postMessage(result, []);
});
