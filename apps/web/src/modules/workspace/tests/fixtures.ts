// Shared test fixtures of the Workspace module (not part of the public API; imported by tests only).
import type { DockableDefinition } from '../domain/dockable';

export const CHAT_AND_MUSIC: readonly DockableDefinition[] = [
  { id: 'music', dockOrder: 1, basePath: '/music' },
  { id: 'chat', dockOrder: 0, basePath: '/chat', param: 'conversationId' },
];
