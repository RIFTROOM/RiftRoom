// VIOLATION application-not-to-adapters (L3): application imports a concrete adapter.
import { createChatHttpApi } from '../infrastructure/http/chat-http-api';
export const send = () => createChatHttpApi();
