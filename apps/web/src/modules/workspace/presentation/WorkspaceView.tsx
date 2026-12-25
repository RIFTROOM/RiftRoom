import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { Link, useLocation } from 'react-router';
import { useStore } from 'zustand';
import {
  Avatar,
  AvatarFallback,
  Badge,
  Bell,
  Bookmark,
  Button,
  House,
  NavigationSidebar,
  NavigationStrip,
  Search,
  Users,
  WorkspaceDock,
  WorkspaceDockItem,
  WorkspaceFrame,
  WorkspaceHeader,
  WorkspaceStage,
  cn,
  type NavigationItem,
  type NavigationLinkRenderProps,
} from '@riftroom/ui';
import { useWorkspaceContext, type DockableSurface, type SurfacePage, type WorkspaceAccount } from './context';
import { SurfaceFrame } from './SurfaceFrame';

const HOME_ID = 'home';
const STAGE_LABEL = 'Головна область';
const NAVIGATION_LABEL = 'Основна навігація';
const SEARCH_SOON = 'Пошук людей, музики й постів — незабаром';

/** Sections of the app that do not exist yet: in the sidebar, disabled and named so (D-15). */
const SOON: Record<'search' | 'friends' | 'saved', NavigationItem> = {
  search: { id: 'search', label: 'Пошук', note: 'незабаром', icon: Search, disabled: true },
  friends: { id: 'friends', label: 'Друзі', note: 'незабаром', icon: Users, disabled: true },
  saved: { id: 'saved', label: 'Збережене', note: 'незабаром', icon: Bookmark, disabled: true },
};

/** Without an account slot the profile leads to sign-in, coming back to the open page. */
const GUEST: WorkspaceAccount = { name: 'Гість', initials: 'Г', label: 'Увійти', caption: 'Увійти', href: '/login', returnHere: true };
const PROFILE_ITEM_ID = 'profile';

/**
 * A link that, for sign-in, carries the open page as `?returnTo=` (sign-in brings the user back).
 * Only this link follows the location, so navigating never re-renders the whole shell for it.
 */
function AccountLink({ account, ...props }: { account: WorkspaceAccount } & Omit<ComponentProps<typeof Link>, 'to'>) {
  const location = useLocation();
  const here = `${location.pathname}${location.search}`;
  const to = account.returnHere && here !== '/' ? `${account.href}?${new URLSearchParams({ returnTo: here }).toString()}` : account.href;
  return <Link to={to} {...props} />;
}

/** The rail is router-agnostic: it renders our router's <Link> through `renderLink`. */
function navLinkRenderer(account: WorkspaceAccount) {
  return function renderNavLink({ item, children, ...props }: NavigationLinkRenderProps) {
    if (item.id === PROFILE_ITEM_ID) {
      return (
        <AccountLink account={account} {...props}>
          {children}
        </AccountLink>
      );
    }
    return (
      <Link to={item.href ?? '/'} {...props}>
        {children}
      </Link>
    );
  };
}

/** Wordmark; on the compact icon rail (48–80rem) a monogram that fits 72px. */
function Brand({ rail = false }: { rail?: boolean }) {
  return (
    <Link
      to="/"
      aria-label="RIFTROOM — головна"
      className="rounded-md text-lead font-semibold tracking-[0.18em] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      {rail ? (
        <>
          <span aria-hidden="true" className="@7xl/workspace:hidden">
            R
          </span>
          <span aria-hidden="true" className="hidden @7xl/workspace:inline">
            RIFTROOM
          </span>
        </>
      ) : (
        <span aria-hidden="true">RIFTROOM</span>
      )}
    </Link>
  );
}

/** Global search in the top bar (D-15). Not available yet — shown disabled and labelled so. */
function HeaderSearch() {
  return (
    <div className="mx-auto hidden h-10 w-full max-w-[34rem] items-center gap-3 rounded-xl bg-surface-1 px-4 text-subtle-foreground @3xl/workspace:flex">
      <Search aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.75} />
      <input
        type="search"
        disabled
        aria-label={SEARCH_SOON}
        placeholder={SEARCH_SOON}
        className="w-full min-w-0 bg-transparent text-body outline-none placeholder:text-subtle-foreground disabled:cursor-not-allowed"
      />
    </div>
  );
}

/** Phones have no sidebar profile (the bottom bar has no room): the account sits in the top bar. */
function HeaderAccount({ account, className }: { account: WorkspaceAccount; className?: string }) {
  return (
    <AccountLink
      account={account}
      aria-label={account.label}
      className={cn(
        'inline-flex size-10 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        className,
      )}
    >
      <Avatar aria-hidden="true" className="size-8">
        {/* One letter: it begins the name in the label, as two initials do not (WCAG 2.5.3). */}
        <AvatarFallback className="bg-surface-2 text-caption text-foreground">{[...account.initials][0]}</AvatarFallback>
      </Avatar>
    </AccountLink>
  );
}

function HeaderActions({ notice, account }: { notice?: { label: string; description: string }; account: WorkspaceAccount }) {
  return (
    <>
      {notice && (
        <Badge variant="outline" className="mr-2 hidden border-border text-muted-foreground @5xl/workspace:inline-flex" title={notice.description}>
          {notice.label}
        </Badge>
      )}
      <Button variant="ghost" size="icon-lg" disabled aria-label={SEARCH_SOON} className="text-muted-foreground @3xl/workspace:hidden">
        <Search strokeWidth={1.75} />
      </Button>
      <Button variant="ghost" size="icon-lg" disabled aria-label="Сповіщення (незабаром)" className="text-muted-foreground">
        <Bell strokeWidth={1.75} />
      </Button>
      <HeaderAccount account={account} className="ml-1 @3xl/workspace:hidden" />
    </>
  );
}

/**
 * The app shell (D-15, Apple-inspired; routes `/`, `/chat`, `/chat/:id`, `/music`): Sidebar · main
 * content · context panel. It renders what the Workspace module computed — `layout` from the module
 * store, derived from the URL — and wires the move actions to its use cases. The Stage is the main
 * content (Home = the Feed when no module is in it), the Dock is the context panel (only modules
 * that opt in, e.g. Now Playing). Which module sits where is never decided here.
 *
 * Moving a module between Dock and Stage re-renders it into the other container: it remounts by
 * design (ADR-0006). What must survive lives outside React — module stores, the URL, and the
 * Workspace SurfaceMemory (scroll); focus is moved explicitly to the module's heading in its new
 * place and the move is announced (DESIGN §6).
 */
export function WorkspaceView() {
  const { workspace, surfaces, home: Home, panel: Panel, notice, account = GUEST } = useWorkspaceContext();
  const renderNavLink = useMemo(() => navLinkRenderer(account), [account]);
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

  // Focus follows the move (DESIGN §6), never on first load: to the module's heading in the main
  // area when it opened there; back in the context panel when it returned there; otherwise — a module
  // the panel does not show (Chat), or a panel hidden on this width — to the page that is open now
  // (Home). Surfaces are lazy: the target may not be in the DOM yet, so it is focused as soon as its
  // frame reports it is ready.
  const pendingFocus = useRef<string | null>(null);
  const focusSurface = useCallback((id: string) => {
    const surface = frameRef.current?.querySelector<HTMLElement>(`[data-dockable-surface="${id}"]`);
    const heading = surface?.querySelector<HTMLElement>('h2');
    if (!heading || !(heading.checkVisibility?.() ?? true)) return false;
    if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
    pendingFocus.current = null;
    return true;
  }, []);
  const onSurfaceReady = useCallback(
    (id: string) => {
      if (pendingFocus.current === id) focusSurface(id);
    },
    [focusSurface],
  );
  useEffect(() => {
    if (!move) return;
    const returnedToPanel = move.to === null && move.from !== null && surfaces.some((surface) => surface.id === move.from && surface.inContextPanel);
    const target = move.to ?? (returnedToPanel ? move.from : null) ?? 'home';
    pendingFocus.current = target;
    if (focusSurface(target) || target === 'home') return;
    // Rendered but not visible (the context panel is hidden at this width): the open page takes focus.
    // Not rendered yet (a lazy surface): it takes focus when its frame is ready.
    if (frameRef.current?.querySelector(`[data-dockable-surface="${target}"]`)) {
      pendingFocus.current = 'home';
      focusSurface('home');
    }
  }, [move, surfaces, focusSurface]);

  // Sidebar (D-15): Home, Search, the module sections in registration order, Friends, Saved.
  const moduleItems = surfaces.flatMap((surface): NavigationItem[] => {
    if (!workspace.registry.all.some((definition) => definition.id === surface.id)) return [];
    const href = useCases.stagePath(surface.id);
    return href.ok ? [{ id: surface.id, label: surface.label, icon: surface.icon, href: href.value }] : [];
  });
  const navItems: NavigationItem[] = [{ id: HOME_ID, label: 'Головна', icon: House, href: '/' }, SOON.search, ...moduleItems, SOON.friends, SOON.saved];
  // The context panel shows the Dock modules that opt in (Now Playing) and its own section (Friends
  // Activity); neither → no panel at all.
  const panelSlots = layout.dock.filter((slot) => surfaceFor(slot.id)?.inContextPanel);

  const stageSurface = stageId === null ? undefined : surfaceFor(stageId);
  const StageSurface = stageSurface?.Surface;
  const mini = surfaces.find((surface) => surface.Mini && surface.id !== stageId);
  const Mini = mini?.Mini;
  const announcement = move ? announce(move, surfaceFor) : '';
  const announcer = (
    <output aria-live="polite" aria-atomic="true" className="sr-only" data-testid="workspace-announcer">
      {announcement}
    </output>
  );

  // A module with a page of its own: the shell steps aside and hands over what must stay reachable. Focus, scroll memory
  // and the announcement work as everywhere — they need only the surface's frame.
  if (StageSurface && stageSurface.ownsPage && stageId !== null && layout.stage.kind === 'dockable') {
    const page: SurfacePage = {
      label: STAGE_LABEL,
      navigation: (
        <>
          <h1 className="sr-only">RIFTROOM</h1>
          <NavigationStrip label={NAVIGATION_LABEL} items={navItems} activeId={stageId} renderLink={renderNavLink} />
        </>
      ),
      account: (
        <>
          {notice && (
            <Badge variant="outline" className="hidden border-foreground/30 text-foreground lg:inline-flex" title={notice.description}>
              {notice.label}
            </Badge>
          )}
          <HeaderAccount account={account} />
        </>
      ),
      hrefOf: (param) => {
        const path = useCases.stagePath(stageId, param);
        return path.ok ? path.value : '/';
      },
    };
    return (
      <div ref={frameRef} className="contents">
        {announcer}
        <SurfaceFrame key={stageId} id={stageId} param={layout.stage.param} onReady={onSurfaceReady}>
          <StageSurface
            placement="stage"
            param={layout.stage.param}
            page={page}
            onOpenInStage={(param) => useCases.openInStage(stageId, param)}
            onReturnToDock={() => useCases.returnToDock(stageId)}
          />
        </SurfaceFrame>
      </div>
    );
  }

  return (
    <div ref={frameRef} className="contents">
    {announcer}
    <WorkspaceFrame
      header={
        <WorkspaceHeader brand={<Brand />} actions={<HeaderActions notice={notice} account={account} />}>
          <h1 className="sr-only">RIFTROOM</h1>
          <HeaderSearch />
        </WorkspaceHeader>
      }
      navigation={
        <NavigationSidebar
          label={NAVIGATION_LABEL}
          items={navItems}
          activeId={stageId ?? HOME_ID}
          renderLink={renderNavLink}
          brand={<Brand rail />}
          profile={{ name: account.name, initials: account.initials, label: account.label, caption: account.caption, href: account.href }}
        />
      }
      dock={
        panelSlots.length === 0 && !Panel ? undefined : (
        <WorkspaceDock label="Віджети">
          {panelSlots.map((slot) => {
            const surface = surfaceFor(slot.id);
            if (!surface) return null;
            const { Surface } = surface;
            return (
              // Next to the panel's own section a module keeps its natural size (Now Playing on top).
              <WorkspaceDockItem key={slot.id} size={slot.placement === 'dock-shared' || Panel ? surface.dockSize : 'flexible'}>
                <SurfaceFrame id={slot.id} param={null} onReady={onSurfaceReady}>
                  <Surface placement={slot.placement} param={null} onOpenInStage={(param) => useCases.openInStage(slot.id, param)} />
                </SurfaceFrame>
              </WorkspaceDockItem>
            );
          })}
          {Panel && (
            <WorkspaceDockItem key="panel" size="natural">
              <Panel />
            </WorkspaceDockItem>
          )}
        </WorkspaceDock>
        )
      }
      stage={
        <WorkspaceStage
          label={STAGE_LABEL}
          // No module in the main area → Home (the Feed), framed like any surface so its scroll
          // position survives a module taking the main area and leaving it again.
          home={
            Home ? (
              <SurfaceFrame id="home" param={null} onReady={onSurfaceReady}>
                <Home />
              </SurfaceFrame>
            ) : undefined
          }
        >
          {StageSurface && stageId !== null && layout.stage.kind === 'dockable' ? (
            <SurfaceFrame key={stageId} id={stageId} param={layout.stage.param} onReady={onSurfaceReady}>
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
