/*
 * IdGenerator — new entity ids as a port (backend shared kernel). ARCHITECTURE §5.5: ids are UUIDv7 generated
 * by the application. The implementation (node:crypto) lives in platform/runtime: application code imports no
 * Node built-ins (L5).
 */
export interface IdGenerator {
  /** A new UUIDv7 in canonical text form. */
  next(): string;
}

/** Nest injection token for the IdGenerator port. */
export const ID_GENERATOR = Symbol('IdGenerator');
