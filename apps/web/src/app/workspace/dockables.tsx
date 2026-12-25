import { MessageCircle, Music } from '@riftroom/ui';
import { loadChatSurface } from '../../modules/chat';
import { loadMusicSurfaces } from '../../modules/music';
import { loadFeedSurface, loadFriendsActivity } from '../../modules/social';
import type { DockableDefinition, DockableSurface } from '../../modules/workspace';
import { preloadable } from './preloadable';

/*
 * The dockable modules the composition root registers with the Workspace (ADR-0003), and Home (the
 * Feed). The surfaces come from the modules' public APIs. The Workspace only sees ids, routes and
 * components — it never imports Chat, Music or Social (rule F7).
 */

export const dockableDefinitions: readonly DockableDefinition[] = [
  { id: 'chat', dockOrder: 0, basePath: '/chat', param: 'conversationId' },
  { id: 'music', dockOrder: 1, basePath: '/music', param: 'view', rememberParam: false },
];

/** Document titles of the Stage surfaces (RootRoute reads them). */
export const dockableRouteCopy: Readonly<Record<string, { title: string }>> = {
  chat: { title: 'Чат' },
  music: { title: 'Музика' },
};

// Code-split: the surfaces are not in the initial chunk. They are fetched together with the Workspace
// view (see preloadDockableSurfaces) — not after it has rendered — so nothing waits on a second round
// of requests, and once loaded they render without suspending (see preloadable).
const chat = preloadable(loadChatSurface, (m) => m.ChatSurface);
const music = preloadable(loadMusicSurfaces, (m) => m.MusicSurface);
const musicMini = preloadable(loadMusicSurfaces, (m) => m.MusicMini);
const feed = preloadable(loadFeedSurface, (m) => m.FeedSurface);
const friends = preloadable(loadFriendsActivity, (m) => m.FriendsActivitySurface);

/** Starts loading every surface; the Workspace route awaits it alongside its own view. */
export const preloadDockableSurfaces = () => Promise.all([chat.preload(), music.preload(), musicMini.preload(), feed.preload(), friends.preload()]);

const ChatSurface = chat.Component;
const MusicSurface = music.Component;
const MusicMini = musicMini.Component;

/** Home — the social Feed (D-15 app shell): what the main area shows when no module is in it. */
export const workspaceHome = feed.Component;

/** Friends Activity — the context panel's own section, under Now Playing (D-15). */
export const workspacePanel = friends.Component;

// Order = order in the navigation (D-15: Music before Chat). The Dock order of the layout model
// (`dockOrder` above) is unchanged.
export const dockableSurfaces: readonly DockableSurface[] = [
  {
    id: 'music',
    label: 'Музика',
    icon: Music,
    dockSize: 'natural',
    Surface: MusicSurface,
    Mini: MusicMini,
    // Now Playing lives in the context panel while Music is not the open page.
    inContextPanel: true,
    // Its page is a frame of its own: floating widgets over the cover (DESIGN D-17).
    ownsPage: true,
    announcements: { opened: 'Музику відкрито', returned: 'Музику згорнуто в панель «Зараз грає»' },
  },
  {
    id: 'chat',
    label: 'Чат',
    icon: MessageCircle,
    dockSize: 'flexible',
    Surface: ChatSurface,
    // A section of its own: Home is not taken by a messenger (D-15).
    announcements: { opened: 'Чат відкрито', returned: 'Чат закрито' },
  },
];
