// Allowed (F2): chat may depend on auth, social and music (through index.ts).
import { auth } from '../auth/index';
import { music } from '../music/index';
export const ok = [auth, music];
