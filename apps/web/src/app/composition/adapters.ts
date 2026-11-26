import type { ChatApiPort } from '../../modules/chat';

/**
 * Outbound adapters of the frontend modules, chosen explicitly by whoever creates the app. There is
 * no default: a production composition never gets demo infrastructure by accident (rule F9). Today
 * only the demo set exists (adapters.demo.ts); an HTTP set joins it with the backend (Stage 5+).
 */
export interface AppAdapters {
  readonly chatApi: ChatApiPort;
}
