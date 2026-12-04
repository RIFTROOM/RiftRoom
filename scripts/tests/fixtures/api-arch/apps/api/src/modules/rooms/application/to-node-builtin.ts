// VIOLATION api-application-npm-allowlist (L5): no Node built-ins in application code — ids, clocks and
// randomness come through ports.
import { randomUUID } from 'node:crypto';
export const newId = () => randomUUID();
