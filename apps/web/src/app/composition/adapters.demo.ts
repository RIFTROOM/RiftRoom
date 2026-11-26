import { createDemoChatApi } from '../../modules/chat/infrastructure/demo';
import type { AppAdapters } from './adapters';

/**
 * The demo adapters — the only file outside the modules that may import `infrastructure/demo`
 * (rule F9a). The production build accepts it only in demo mode, `vite build --mode demo` (F9c).
 * In memory, nothing is sent anywhere, not realtime.
 */
export function createDemoAdapters(): AppAdapters {
  return { chatApi: createDemoChatApi() };
}
