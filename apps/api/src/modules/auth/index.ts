/*
 * Public API of the `auth` module (B1, B2): the Nest module and the facade with its token. Credentials and
 * session creation stay inside the module — the auth flows of Stage 6.3+ use them from here.
 */
export { AuthModule } from './auth.module.js';
export { AUTH_FACADE, type AuthFacade } from './application/facade/auth.facade.js';
