// VIOLATION web-module-allowlist-chat (F2): the Chat must not know the Workspace — the composition
// root plugs the Chat surface into it (Stage 4 PR D1).
import { workspace } from '../../workspace/index';
export const leaked = workspace;
