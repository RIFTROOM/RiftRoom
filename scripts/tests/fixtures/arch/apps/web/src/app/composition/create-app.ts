// Composition root: importing module factories and adapters is allowed here.
import { createChatHttpApi } from '../../modules/chat/infrastructure/http/chat-http-api';
export const app = { chat: createChatHttpApi() };
