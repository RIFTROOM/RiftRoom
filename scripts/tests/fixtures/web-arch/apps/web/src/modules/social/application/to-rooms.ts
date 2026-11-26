// VIOLATION web-module-allowlist-social (F2): social may depend only on auth.
import { rooms } from '../../rooms/index';
export const leaked = rooms;
