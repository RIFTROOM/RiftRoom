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

// Lazy: the widgets are not in the initial chunk. They are fetched together with the Workspace view
// (see preloadDockableSurfaces) — not after it has rendered — so the Dock never waits on a second
// round of requests.
const loadChat = () => import('./ChatSurface');
const loadMusic = () => import('./MusicSurface');

/** Starts loading every dockable surface; the Workspace route awaits it alongside its own view. */
export const preloadDockableSurfaces = () => Promise.all([loadChat(), loadMusic()]);

const ChatSurface = lazy(() => loadChat().then((m) => ({ default: m.ChatSurface })));
const MusicSurface = lazy(() => loadMusic().then((m) => ({ default: m.MusicSurface })));
const MusicMini = lazy(() => loadMusic().then((m) => ({ default: m.MusicMini })));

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
