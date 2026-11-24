// VIOLATION platform-not-to-modules-or-app (F5): platform imports a business module.
import type { Message } from '../../modules/chat/index';
export type Payload = Message;
