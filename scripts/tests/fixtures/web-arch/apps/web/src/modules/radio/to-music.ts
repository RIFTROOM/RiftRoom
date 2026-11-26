// VIOLATION web-unknown-module (F2): a module missing from the allowlist table depends on another module.
import { music } from '../music/index';
export const leaked = music;
