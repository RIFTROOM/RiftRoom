// VIOLATION web-no-deep-module-imports (F1): deep import into another module.
import type { Message } from '../../chat/domain/message';
// Allowed: the other module's public index.ts.
import type { Message as PublicMessage } from '../../chat/index';
export type Joined = [Message, PublicMessage];
