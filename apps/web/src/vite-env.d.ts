/// <reference types="vite/client" />

/** Build-time variables (see app/composition/app-config.ts). Never secrets: they ship in the bundle. */
interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  /** `enabled`: Auth over the local API — honoured only under `vite` development (main.tsx), never in a build. */
  readonly VITE_RIFTROOM_AUTH_HTTP?: string;
}
