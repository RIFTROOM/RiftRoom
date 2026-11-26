// VIOLATION web-demo-adapters-only-from-adapters-demo (F9a): demo adapters outside adapters.demo.ts.
import { createDemoChatAdapter } from '../../modules/chat/infrastructure/demo/index';
export const leaked = createDemoChatAdapter;
