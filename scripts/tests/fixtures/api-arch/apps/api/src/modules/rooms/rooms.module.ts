// ALLOWED (B2): the module file imports another module's Nest module through its public index.ts.
import { USERS_FACADE } from '../users/index';
export const imports = [USERS_FACADE];
