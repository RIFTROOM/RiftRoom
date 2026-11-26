// VIOLATION ui-no-node-builtins (G5): browser code imports a Node built-in.
import { readFileSync } from 'node:fs';
export const read = readFileSync;
