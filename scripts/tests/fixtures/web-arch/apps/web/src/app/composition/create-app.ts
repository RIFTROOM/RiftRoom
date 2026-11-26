// Allowed (F3b): the composition root wires module factories and adapter indexes.
import { createChatModule } from '../../modules/chat/chat.module';
import { createChatHttpApi } from '../../modules/chat/infrastructure/index';
export const app = [createChatModule, createChatHttpApi];
