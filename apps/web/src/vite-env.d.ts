/// <reference types="vite/client" />

/** Build-time variables (see app/composition/app-config.ts). Never secrets: they ship in the bundle. */
interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
}
