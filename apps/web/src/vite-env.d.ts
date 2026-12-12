/// <reference types="vite/client" />

/** Build-time variables (see app/composition/app-config.ts). Never secrets: they ship in the bundle. */
interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  /** `enabled`: Auth over the local API — honoured only under `vite` development (main.tsx), never in a build. */
  readonly VITE_RIFTROOM_AUTH_HTTP?: string;
  /** The local mail catcher (Mailpit), e.g. http://127.0.0.1:8025 — used only together with the line above, never in a build. */
  readonly VITE_RIFTROOM_MAILPIT_URL?: string;
}
