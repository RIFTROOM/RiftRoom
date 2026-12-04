// VIOLATION (B2): application code imports a value from another module's index.ts — it must use its own port.
import { USERS_FACADE } from '../../users/index';
export const token = USERS_FACADE;
