// VIOLATION web-module-factory-only-own-tests (F3b): a test reaching another module's factory.
import { createChatModule } from '../../chat/chat.module';
export const leaked = createChatModule;
