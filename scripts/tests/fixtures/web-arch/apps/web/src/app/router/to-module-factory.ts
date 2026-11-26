// VIOLATION web-module-factory-only-from-composition (F3b): the router reaches a module factory.
import { createChatModule } from '../../modules/chat/chat.module';
export const leaked = createChatModule;
