/*
 * Clock — the current time as a port (backend shared kernel, like unit-of-work.ts), so that use cases with
 * expiry rules can be tested with a fake clock. The system implementation lives in platform/runtime.
 */
export interface Clock {
  now(): Date;
}

/** Nest injection token for the Clock port. */
export const CLOCK = Symbol('Clock');
