// VIOLATION api-unknown-module (B3): a module outside the graph of ARCHITECTURE §5.3 depends on nothing until
// the graph says so.
import { USERS_FACADE } from '../../users/index';
export const usersFacade = USERS_FACADE;
