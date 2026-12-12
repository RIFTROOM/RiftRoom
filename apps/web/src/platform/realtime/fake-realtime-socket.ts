import type { RealtimeSocket } from './realtime-socket';

/** A scripted RealtimeSocket for tests: the test plays the server. */
export interface FakeRealtimeSocket extends RealtimeSocket {
  readonly connects: number;
  readonly disconnects: number;
  readonly requests: { name: string; payload: unknown }[];
  /** The ack the next requests get (a function of the request), or a rejection. */
  answer: (name: string, payload: unknown) => Promise<unknown>;
  serverConnect(): void;
  serverDisconnect(reason: string): void;
  serverRefuse(code?: string): void;
  serverEvent(name: string, payload: unknown): void;
  readonly connected: boolean;
}

export function createFakeRealtimeSocket(): FakeRealtimeSocket {
  const on = { connect: [] as (() => void)[], disconnect: [] as ((reason: string) => void)[], error: [] as ((code?: string) => void)[], event: [] as ((n: string, p: unknown) => void)[] };
  let connects = 0;
  let disconnects = 0;
  let connected = false;
  const requests: { name: string; payload: unknown }[] = [];
  const fake: FakeRealtimeSocket = {
    get connects() {
      return connects;
    },
    get disconnects() {
      return disconnects;
    },
    get connected() {
      return connected;
    },
    requests,
    answer: () => Promise.resolve({ ok: true, data: { serverTime: 0 } }),
    connect: () => void (connects += 1),
    disconnect() {
      disconnects += 1;
      if (!connected) return;
      connected = false;
      for (const listener of on.disconnect) listener('io client disconnect');
    },
    onConnect: (listener) => void on.connect.push(listener),
    onDisconnect: (listener) => void on.disconnect.push(listener),
    onConnectError: (listener) => void on.error.push(listener),
    onEvent: (listener) => void on.event.push(listener),
    request(name, payload) {
      requests.push({ name, payload });
      return fake.answer(name, payload);
    },
    dispose: () => fake.disconnect(),
    serverConnect() {
      connected = true;
      for (const listener of on.connect) listener();
    },
    serverDisconnect(reason) {
      connected = false;
      for (const listener of on.disconnect) listener(reason);
    },
    serverRefuse(code) {
      for (const listener of on.error) listener(code);
    },
    serverEvent(name, payload) {
      for (const listener of on.event) listener(name, payload);
    },
  };
  return fake;
}
