// VIOLATION workspace-not-to-modules (F7): the Workspace imports a module it must not know.
import { chat } from '../../chat/index';
export const leaked = chat;
