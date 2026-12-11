/*
 * Public API of the `auth` module (B1, B2): the Nest modules and the facade with its token. Credentials and
 * session creation stay inside the module.
 *
 * - AuthModule — sessions for other modules (SessionGuard, AUTH_FACADE); no endpoints.
 * - AuthHttpModule — the auth endpoints (Stage 6.3: registration and e-mail verification); imported by AppModule
 *   only with RIFTROOM_AUTH_HTTP=enabled.
 * - AuthRealtimeModule — what the realtime endpoint's handshake needs (Stage 7.1): passed by AppModule to
 *   RealtimeModule.forRoot, with the same opt-in.
 */
export { AuthModule } from './auth.module.js';
export { AuthHttpModule } from './auth-http.module.js';
export { AuthRealtimeModule } from './infrastructure/realtime/auth-realtime.module.js';
export { AUTH_FACADE, type AuthFacade } from './application/facade/auth.facade.js';
