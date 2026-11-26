import { Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useStore } from 'zustand';
import {
  Badge,
  Bell,
  Button,
  House,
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
import { useWorkspaceContext, type DockableSurface } from './context';
import { SurfaceFrame } from './SurfaceFrame';

const HOME_ID = 'home';
/**
 * One element for the view's whole life: React bails out on the same element, so a Workspace
 * re-render (a move, a navigation) never even re-renders the Rift.
 */
const RIFT_BACKGROUND = <Rift variant="hero" />;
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
 * The Dynamic Workspace (routes `/`, `/chat`, `/chat/:id`, `/music`). It renders what the
 * Workspace module computed — `layout` from the module store, derived from the URL — and wires
 * the move actions to its use cases. Which module sits where is never decided here.
 *
 * Moving a module between Dock and Stage re-renders it into the other container: it remounts by
 * design (ADR-0006). What must survive lives outside React — module stores, the URL, and the
 * Workspace SurfaceMemory (scroll); focus is moved explicitly to the module's heading in its new
 * place and the move is announced (DESIGN §6).
 */
export function WorkspaceView() {
  const { workspace, surfaces, notice } = useWorkspaceContext();
  const layout = useStore(workspace.store, (state) => state.layout);
  // Subscribed so the rail links follow the remembered reopen targets (e.g. the last conversation).
  useStore(workspace.store, (state) => state.preferences);
  const { useCases } = workspace;
  const surfaceFor = (id: string): DockableSurface | undefined => surfaces.find((surface) => surface.id === id);
  const stageId = layout.stage.kind === 'dockable' ? layout.stage.id : null;
  const frameRef = useRef<HTMLDivElement>(null);

  // The last move, derived while rendering (no effect → no extra render): from → to of the Stage.
  const [trackedStage, setTrackedStage] = useState(stageId);
  const [move, setMove] = useState<{ readonly from: string | null; readonly to: string | null } | null>(null);
  if (trackedStage !== stageId) {
    setTrackedStage(stageId);
    setMove({ from: trackedStage, to: stageId });
  }

  // Focus follows the module that moved: its heading in the Stage when it opened there, its
  // heading back in the Dock when it returned (DESIGN §6). Never on first load.
  useEffect(() => {
    if (!move) return;
    const target = move.to ?? move.from;
    const surface = frameRef.current?.querySelector<HTMLElement>(`[data-dockable-surface="${target}"]`);
    const heading = surface?.querySelector<HTMLElement>('h2') ?? frameRef.current?.querySelector<HTMLElement>('main');
    if (!heading) return;
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }, [move]);

  const navItems: NavigationItem[] = [
    { id: HOME_ID, label: 'Головна', icon: House, href: '/' },
    ...workspace.registry.all.flatMap((definition) => {
      const surface = surfaceFor(definition.id);
      const href = useCases.stagePath(definition.id);
      return surface && href.ok ? [{ id: definition.id, label: surface.label, icon: surface.icon, href: href.value }] : [];
    }),
  ];

  const stageSurface = stageId === null ? undefined : surfaceFor(stageId);
  const StageSurface = stageSurface?.Surface;
  const mini = surfaces.find((surface) => surface.Mini && surface.id !== stageId);
  const Mini = mini?.Mini;
  const announcement = move ? announce(move, surfaceFor) : '';

  return (
    <div ref={frameRef} className="contents">
    <output aria-live="polite" aria-atomic="true" className="sr-only" data-testid="workspace-announcer">
      {announcement}
    </output>
    <WorkspaceFrame
      // The Infinite Rift is the background of the whole Workspace (Stage 4 PR D2.5): one instance for
      // every Workspace route — the view stays mounted across /, /chat, /chat/:id and /music, so the
      // Rift (and its WebGL context) is never re-created by navigation or by moving a module.
      background={RIFT_BACKGROUND}
      header={
        <WorkspaceHeader brand={<Brand />} actions={<HeaderActions />}>
          <h1 className="sr-only">Робочий простір RIFTROOM</h1>
          {notice && (
            <div className="hidden justify-center @3xl/workspace:flex">
              <Badge variant="outline" className="text-muted-foreground" title={notice.description}>
                {notice.label}
              </Badge>
            </div>
          )}
        </WorkspaceHeader>
      }
      navigation={
        <NavigationSidebar
          label="Основна навігація"
          items={navItems}
          footerItems={footerItems}
          activeId={stageId ?? HOME_ID}
          renderLink={renderNavLink}
        />
      }
      dock={
        <WorkspaceDock label="Віджети">
          {layout.dock.map((slot) => {
            const surface = surfaceFor(slot.id);
            if (!surface) return null;
            const { Surface } = surface;
            return (
              <WorkspaceDockItem key={slot.id} size={slot.placement === 'dock-shared' ? surface.dockSize : 'flexible'}>
                <SurfaceFrame id={slot.id} param={null}>
                  <Surface placement={slot.placement} param={null} onOpenInStage={(param) => useCases.openInStage(slot.id, param)} />
                </SurfaceFrame>
              </WorkspaceDockItem>
            );
          })}
        </WorkspaceDock>
      }
      stage={
        <WorkspaceStage label="Головна область">
          {StageSurface && stageId !== null && layout.stage.kind === 'dockable' ? (
            <SurfaceFrame key={stageId} id={stageId} param={layout.stage.param}>
              <StageSurface
                placement="stage"
                param={layout.stage.param}
                onOpenInStage={(param) => useCases.openInStage(stageId, param)}
                onReturnToDock={() => useCases.returnToDock(stageId)}
              />
            </SurfaceFrame>
          ) : undefined}
        </WorkspaceStage>
      }
      miniPlayer={
        Mini && mini ? (
          <Suspense fallback={null}>
            <Mini onOpenInStage={() => useCases.openInStage(mini.id)} />
          </Suspense>
        ) : undefined
      }
    />
    </div>
  );
}

/** "Музику відкрито в головній області. Чат повернуто на бічну панель." */
function announce(move: { from: string | null; to: string | null }, surfaceFor: (id: string) => DockableSurface | undefined): string {
  const opened = move.to === null ? undefined : surfaceFor(move.to)?.announcements.opened;
  const returned = move.from === null ? undefined : surfaceFor(move.from)?.announcements.returned;
  return [opened, returned].filter(Boolean).join('. ');
}
