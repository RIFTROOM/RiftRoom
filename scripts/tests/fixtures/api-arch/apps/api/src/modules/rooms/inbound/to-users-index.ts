// VIOLATION (B2): an inbound adapter (controller, gateway) imports another module's public API directly.
import { USERS_FACADE } from '../../users/index';
export const token = USERS_FACADE;
