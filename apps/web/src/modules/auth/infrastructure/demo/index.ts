// Demo adapter of the Auth module. Imported only by app/composition/adapters.demo.ts and the port
// contract tests (rule F9); never part of a non-demo production build (F9c).
export { createDemoAuthApi, DEMO_ACCOUNT, DEMO_SESSION_KEY, type DemoAuthOptions, type DemoSessionStorage } from './demo-auth-api';
