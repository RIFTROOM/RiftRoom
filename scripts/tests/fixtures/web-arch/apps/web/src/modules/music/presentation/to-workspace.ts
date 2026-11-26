// VIOLATION web-module-allowlist-music (F2): Music must not know the Workspace — the composition
// root plugs the Music surfaces into it (Stage 4 PR D2).
import { workspace } from '../../workspace/index';
export const leaked = workspace;
