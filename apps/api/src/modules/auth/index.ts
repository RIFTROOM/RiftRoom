/*
 * Public API of the `auth` module (B1, B2): the Nest modules and the facade with its token. Credentials and
 * session creation stay inside the module.
 *
 * - AuthModule — sessions for other modules (SessionGuard, AUTH_FACADE); no endpoints.
 * - AuthHttpModule — the auth endpoints (Stage 6.3: registration and e-mail verification); imported by AppModule
 *   only with RIFTROOM_AUTH_HTTP=enabled.
 */
export { AuthModule } from './auth.module.js';
export { AuthHttpModule } from './auth-http.module.js';
export { AUTH_FACADE, type AuthFacade } from './application/facade/auth.facade.js';
