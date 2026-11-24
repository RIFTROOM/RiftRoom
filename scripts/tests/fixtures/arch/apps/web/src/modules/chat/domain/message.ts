// VIOLATION domain-not-to-outer-layers (L1): domain imports an adapter.
import { createChatHttpApi } from '../infrastructure/http/chat-http-api';
export interface Message { id: string; body: string }
export const api = createChatHttpApi;
