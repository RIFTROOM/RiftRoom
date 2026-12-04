// VIOLATION api-module-allowlist-users (B3): users depends on no other module (rooms -> users would close a cycle).
import { ROOMS_FACADE } from '../../rooms/index';
export const roomsFacade = ROOMS_FACADE;
