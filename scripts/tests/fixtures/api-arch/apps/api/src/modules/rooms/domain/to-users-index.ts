// VIOLATION (B2): the domain imports another module's public API.
import { USERS_FACADE } from '../../users/index';
export const token = USERS_FACADE;
