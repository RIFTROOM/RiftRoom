// HTTP adapter of the Auth module (Stage 6.7). Imported only by app/composition/adapters.local-api.ts — the local
// opt-in composition (VITE_RIFTROOM_AUTH_HTTP=enabled in `vite` development); never by the demo or a production build.
export { createHttpAuthApi, UnexpectedAuthResponseError, type AuthFetch, type HttpAuthOptions } from './http-auth-api';
