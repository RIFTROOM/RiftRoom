import { createContext, use, type ComponentType, type ReactNode } from 'react';
import type { NavigationItem } from '@riftroom/ui';
import type { WorkspaceApi } from '../application/workspace-api';
import type { DockableId } from '../domain/dockable';

/** Props the Workspace passes to a module's surface in the Stage: what it shows and how to move it (ADR-0003). */
export interface DockableSurfaceProps {
  /** Route parameter of the module (e.g. a conversation id). */
  readonly param: string | null;
  /** Open this module in the Stage (optionally at a parameter). */
  readonly onOpenInStage: (param?: string | null) => void;
  /** Return this module to the Dock. */
  readonly onReturnToDock?: () => void;
  /** Only for a module whose page brings its own frame (`ownsPage`). */
  readonly page?: SurfacePage;
}

/** The parts of the app shell a page with a frame of its own must still show, ready to be placed. */
export interface SurfacePage {
  /** Accessible name the page's `<main>` must take. */
  readonly label: string;
  /** The app's heading and global navigation. */
  readonly navigation: ReactNode;
  /** The account, and the app's notice. */
  readonly account: ReactNode;
  /** The address of this module at a parameter: links of the page. */
  readonly hrefOf: (param: string | null) => string;
}

/**
 * Presentation side of a dockable module, registered by the composition root. The Workspace
 * renders it by id; it never imports the module (rule F7).
 */
export interface DockableSurface {
  readonly id: DockableId;
  /** Sidebar label and accessible name. */
  readonly label: string;
  readonly icon: NavigationItem['icon'];

  readonly Surface: ComponentType<DockableSurfaceProps>;
  /** Polite announcements after a move, e.g. "Чат відкрито в головній області". */
  readonly announcements: { readonly opened: string; readonly returned: string };
  /**
   * What the module shows at the bottom of every page while it is docked: Music — the player (DESIGN D-18). Without it a
   * docked module lives only behind its navigation item (Chat: the home page is not taken by a messenger).
   */
  readonly Docked?: ComponentType<{ readonly onOpenInStage: (param?: string | null) => void }>;
  /**
   * In the Stage the module covers the whole Workspace with a page of its own (Music, DESIGN D-17): no sidebar, header or
   * context panel around it. It gets them as `page` and places them itself.
   */
  readonly ownsPage?: boolean;
}

/**
 * The person using the app, as the sidebar (and the phone's top bar) shows them — a presentation
 * slot filled by the composition root from the Auth module; the Workspace never imports Auth (F7).
 */
export interface WorkspaceAccount {
  readonly name: string;
  readonly initials: string;
  /** Accessible name of the control, containing what is visible, e.g. "Олена · Деморежим" or "Увійти". */
  readonly label: string;
  /** Second line in the wide sidebar, e.g. "Деморежим" or "Увійти". */
  readonly caption?: string;
  /** Where the control leads: the account page, or sign-in. */
  readonly href: string;
  /** Sign-in brings the user back to the page that is open: the link gets `?returnTo=<that page>`. */
  readonly returnHere?: boolean;
}

export interface WorkspaceContextValue {
  readonly workspace: WorkspaceApi;
  readonly surfaces: readonly DockableSurface[];
  /**
   * The Workspace home: what the Stage shows when no module is in it (the Feed — Home of the D-15 app shell). A
   * presentation slot registered by the composition root — the Workspace never imports its module,
   * and the layout model (computeLayout) is unchanged: "no module in the Stage" simply renders it.
   */
  readonly home?: ComponentType;
  /**
   * The content of the context panel (Friends Activity — D-15). A presentation slot like `home`: registered by the
   * composition root, never imported by the Workspace (F7), not part of the layout model. Without it there is no panel.
   */
  readonly panel?: ComponentType;
  /** Who is using the app (sidebar profile); without it the sidebar offers sign-in. */
  readonly account?: WorkspaceAccount;
  /** A quiet note in the header (e.g. "Демо-дані"), or none. */
  readonly notice?: { readonly label: string; readonly description: string };
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function useWorkspaceContext(): WorkspaceContextValue {
  const value = use(WorkspaceContext);
  if (!value) throw new Error('RIFTROOM: the Workspace is rendered outside <WorkspaceProvider>.');
  return value;
}
