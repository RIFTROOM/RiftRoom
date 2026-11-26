// Allowed: tests may read files with Node built-ins.
import { readFileSync } from 'node:fs';
export const read = readFileSync;
