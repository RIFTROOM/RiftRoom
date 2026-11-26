import { Suspense } from 'react';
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

const HOME_ID = 'home';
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
 * Moving a module between Dock and Stage is a plain re-render into another container (the module
 * remounts); keeping component instances alive across the move is Stage 4 PR C.
 */
export function WorkspaceView() {
  const { workspace, surfaces, notice } = useWorkspaceContext();
  const layout = useStore(workspace.store, (state) => state.layout);
  // Subscribed so the rail links follow the remembered reopen targets (e.g. the last conversation).
  useStore(workspace.store, (state) => state.preferences);
  const { useCases } = workspace;
  const surfaceFor = (id: string): DockableSurface | undefined => surfaces.find((surface) => surface.id === id);
  const stageId = layout.stage.kind === 'dockable' ? layout.stage.id : null;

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

  return (
    <WorkspaceFrame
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
                <Suspense fallback={null}>
                  <Surface placement={slot.placement} param={null} onOpenInStage={(param) => useCases.openInStage(slot.id, param)} />
                </Suspense>
              </WorkspaceDockItem>
            );
          })}
        </WorkspaceDock>
      }
      stage={
        <WorkspaceStage label="Головна область" rift={<Rift variant="hero" />}>
          {StageSurface && stageId !== null && layout.stage.kind === 'dockable' ? (
            <Suspense fallback={null}>
              <StageSurface
                key={stageId}
                placement="stage"
                param={layout.stage.param}
                onOpenInStage={(param) => useCases.openInStage(stageId, param)}
                onReturnToDock={() => useCases.returnToDock(stageId)}
              />
            </Suspense>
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
  );
}
