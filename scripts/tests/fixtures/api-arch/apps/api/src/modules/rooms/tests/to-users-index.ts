// VIOLATION (B2): module tests import another module's public API — they use the module's own ports and fakes.
import { USERS_FACADE } from '../../users/index';
export const token = USERS_FACADE;
