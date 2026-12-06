/**
 * "Look again" signals between the tabs of this origin, and when a tab comes back to the foreground (Stage 6.7: the
 * session of an account may have changed elsewhere — signed out in another tab, revoked from another device). A
 * signal carries NO data: the message is a fixed word, and every tab then reads the session from the server itself.
 * BroadcastChannel where the browser has it; without it, only the foreground signal works (still correct, later).
 */
export interface TabSignals {
  /** Tells the other tabs (never this one) to look again. */
  publish(): void;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}

const MESSAGE = 'changed';

export function createTabSignals(target: Window, channelName: string): TabSignals {
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  let channel: BroadcastChannel | null = null;
  try {
    const Channel = (target as Window & typeof globalThis).BroadcastChannel;
    channel = typeof Channel === 'function' ? new Channel(channelName) : null;
  } catch {
    channel = null;
  }
  const onMessage = (event: MessageEvent) => {
    if (event.data === MESSAGE) notify();
  };
  const onVisible = () => {
    if (target.document.visibilityState === 'visible') notify();
  };
  channel?.addEventListener('message', onMessage);
  target.addEventListener('focus', notify);
  target.document.addEventListener('visibilitychange', onVisible);

  return {
    publish() {
      // BroadcastChannel.postMessage has no targetOrigin (same-origin by definition) — not window.postMessage.
      if (channel) Reflect.apply(channel.postMessage, channel, [MESSAGE]);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      listeners.clear();
      channel?.removeEventListener('message', onMessage);
      channel?.close();
      channel = null;
      target.removeEventListener('focus', notify);
      target.document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
