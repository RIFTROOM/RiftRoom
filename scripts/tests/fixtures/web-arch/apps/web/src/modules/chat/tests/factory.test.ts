// Allowed (F3b): a module's own tests wire its factory and adapters.
import { createChatModule } from '../chat.module';
import { createChatHttpApi } from '../infrastructure/index';
export const ok = [createChatModule, createChatHttpApi];
