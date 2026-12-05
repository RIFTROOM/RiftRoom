/*
 * EventLog — structured operational events as a port (backend shared kernel). An event is a fixed name plus a
 * few scalar fields the caller builds itself: never an error object, a message from a library, an e-mail address,
 * a token or any other input (policy of platform/observability). The Pino implementation lives in
 * platform/observability (EventLogModule), registered once by AppModule.forRoot.
 */
export type EventFields = Readonly<Record<string, string | number | boolean>>;

export interface EventLog {
  info(event: string, fields?: EventFields): void;
  warn(event: string, fields?: EventFields): void;
  error(event: string, fields?: EventFields): void;
}

/** Nest injection token for the EventLog port. */
export const EVENT_LOG = Symbol('EventLog');
