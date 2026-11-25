import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import {
  Badge,
  Bell,
  Button,
  ChatWidget,
  House,
  MessageCircle,
  Music,
  MusicMiniPlayer,
  MusicWidget,
  NavigationSidebar,
  Rift,
  Search,
  Settings,
  WorkspaceDock,
  WorkspaceDockItem,
  WorkspaceFrame,
  WorkspaceHeader,
  WorkspaceStage,
  type NavigationItem,
  type NavigationLinkRenderProps,
} from '@riftroom/ui';
import { useAppDependencies } from '../../providers/dependencies-context';
import { chatLabels, musicLabels } from './workspace-copy';

// Chat and Music already live in the Dock; opening them in the Stage (routes /chat, /music) is
// Stage 4 PR B (computeLayout + SurfaceNavigatorPort), so their rail items are not actions yet.
const navItems: NavigationItem[] = [
  { id: 'home', label: 'Головна', icon: House, href: '/' },
  { id: 'chat', label: 'Чат', icon: MessageCircle, disabled: true },
  { id: 'music', label: 'Музика', icon: Music, disabled: true },
];
const footerItems: NavigationItem[] = [{ id: 'settings', label: 'Налаштування', icon: Settings, disabled: true }];

/** The rail is router-agnostic: it renders our router's <Link> through `renderLink`. */
function renderNavLink({ item, children, ...props }: NavigationLinkRenderProps) {
  return (
    <Link to={item.href ?? '/'} {...props}>
      {children}
    </Link>
  );
}

function Brand() {
  return (
    <Link
      to="/"
      aria-label="RIFTROOM — головна"
      className="flex items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Rift variant="mark" className="size-6" />
      <span aria-hidden="true" className="text-body font-light tracking-wordmark">
        RIFTROOM
      </span>
    </Link>
  );
}

function HeaderActions() {
  return (
    <>
      <Button variant="ghost" size="icon-lg" disabled aria-label="Пошук (незабаром)" className="text-muted-foreground">
        <Search strokeWidth={1.5} />
      </Button>
      <Button variant="ghost" size="icon-lg" disabled aria-label="Сповіщення (незабаром)" className="text-muted-foreground">
        <Bell strokeWidth={1.5} />
      </Button>
      <Button asChild variant="ghost" size="sm" className="ml-1">
        <Link to="/login">Увійти</Link>
      </Button>
    </>
  );
}

/**
 * Route `/`: the RIFTROOM Workspace assembled from @riftroom/ui — Header A, rail, Dock with Chat and
 * Music (demo data), the empty Stage with the Infinite Rift, the mobile mini player. Only local
 * presentation state lives here (selected conversation, play / like toggles of the demo); there is
 * no audio and no network.
 */
export function WorkspaceScreen() {
  const { workspacePreview } = useAppDependencies();
  const { pathname } = useLocation();
  const { track, queue, progress, positionLabel } = workspacePreview.nowPlaying;
  const [selectedConversation, setSelectedConversation] = useState<string | undefined>(undefined);
  const [isPlaying, setIsPlaying] = useState(false);
  const [liked, setLiked] = useState(false);
  const togglePlaying = () => setIsPlaying((playing) => !playing);

  return (
    <WorkspaceFrame
      header={
        <WorkspaceHeader brand={<Brand />} actions={<HeaderActions />}>
          <h1 className="sr-only">Робочий простір RIFTROOM</h1>
          <div className="hidden justify-center @3xl/workspace:flex">
            <Badge variant="outline" className="text-muted-foreground" title="Чат і музика показують демонстраційні дані; нічого не надсилається.">
              Демо-дані
            </Badge>
          </div>
        </WorkspaceHeader>
      }
      navigation={
        <NavigationSidebar
          label="Основна навігація"
          items={navItems}
          footerItems={footerItems}
          activeId={pathname === '/' ? 'home' : undefined}
          renderLink={renderNavLink}
        />
      }
      dock={
        <WorkspaceDock label="Віджети">
          <WorkspaceDockItem size="flexible">
            <ChatWidget
              placement="dock-shared"
              labels={chatLabels}
              conversations={workspacePreview.conversations}
              activeConversationId={selectedConversation}
              onSelectConversation={setSelectedConversation}
            />
          </WorkspaceDockItem>
          <WorkspaceDockItem size="natural">
            <MusicWidget
              placement="dock-shared"
              labels={musicLabels}
              track={track}
              isPlaying={isPlaying}
              progress={progress}
              positionLabel={positionLabel}
              durationLabel={track.durationLabel}
              queue={queue}
              liked={liked}
              onPlayPause={togglePlaying}
              onToggleLike={() => setLiked((value) => !value)}
            />
          </WorkspaceDockItem>
        </WorkspaceDock>
      }
      stage={<WorkspaceStage label="Головна область" rift={<Rift variant="hero" />} />}
      miniPlayer={
        <MusicMiniPlayer label="Міні-плеєр" labels={musicLabels} track={track} isPlaying={isPlaying} progress={progress} onPlayPause={togglePlaying} />
      }
    />
  );
}
