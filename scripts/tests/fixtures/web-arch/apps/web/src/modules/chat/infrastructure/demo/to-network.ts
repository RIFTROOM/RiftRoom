// VIOLATION web-demo-adapters-not-to-app-or-network (F9b): a demo adapter reaching the network adapter.
import { httpApi } from '../http/chat-http-api';
export const leaked = httpApi;
