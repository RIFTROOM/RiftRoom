import { lazy } from 'react';
import { MessageCircle, Music } from '@riftroom/ui';
import type { DockableDefinition, DockableSurface } from '../../modules/workspace';

/*
 * The dockable modules the composition root registers with the Workspace (ADR-0003). Until the
 * Chat and Music modules exist (Stage 4.3) their surfaces are app-level views over demo data;
 * the Workspace only sees ids, routes and components.
 */

export const dockableDefinitions: readonly DockableDefinition[] = [
  { id: 'chat', dockOrder: 0, basePath: '/chat', param: 'conversationId' },
  { id: 'music', dockOrder: 1, basePath: '/music' },
];

/** Document titles of the Stage surfaces (RootRoute reads them). */
export const dockableRouteCopy: Readonly<Record<string, { title: string }>> = {
  chat: { title: 'Чат' },
  music: { title: 'Музика' },
};

// Lazy: the widgets load with the Workspace view, not with the initial chunk.
const ChatSurface = lazy(() => import('./ChatSurface').then((m) => ({ default: m.ChatSurface })));
const MusicSurface = lazy(() => import('./MusicSurface').then((m) => ({ default: m.MusicSurface })));
const MusicMini = lazy(() => import('./MusicSurface').then((m) => ({ default: m.MusicMini })));

export const dockableSurfaces: readonly DockableSurface[] = [
  {
    id: 'chat',
    label: 'Чат',
    icon: MessageCircle,
    dockSize: 'flexible',
    Surface: ChatSurface,
    announcements: { opened: 'Чат відкрито в головній області', returned: 'Чат повернуто на бічну панель' },
  },
  {
    id: 'music',
    label: 'Музика',
    icon: Music,
    dockSize: 'natural',
    Surface: MusicSurface,
    Mini: MusicMini,
    announcements: { opened: 'Музику відкрито в головній області', returned: 'Музику повернуто на бічну панель' },
  },
];
