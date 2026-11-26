import { createContext, use, type ComponentType } from 'react';
import type { NavigationItem, WorkspacePlacement } from '@riftroom/ui';
import type { WorkspaceApi } from '../application/workspace-api';
import type { DockableId } from '../domain/dockable';

/** Props the Workspace passes to a module's surface: only where it is and how to move it (ADR-0003). */
export interface DockableSurfaceProps {
  readonly placement: WorkspacePlacement;
  /** Route parameter of the module when it is in the Stage (e.g. a conversation id). */
  readonly param: string | null;
  /** Open this module in the Stage (optionally at a parameter). */
  readonly onOpenInStage: (param?: string | null) => void;
  /** Return this module to the Dock — only given while it is in the Stage. */
  readonly onReturnToDock?: () => void;
}

/**
 * Presentation side of a dockable module, registered by the composition root. The Workspace
 * renders it by id; it never imports the module (rule F7).
 */
export interface DockableSurface {
  readonly id: DockableId;
  /** Rail label and accessible name. */
  readonly label: string;
  readonly icon: NavigationItem['icon'];
  /** Height next to another widget (DESIGN D-5 proposal): Chat flexible, Music natural. */
  readonly dockSize: 'flexible' | 'natural';
  readonly Surface: ComponentType<DockableSurfaceProps>;
  /** Polite announcements after a move, e.g. "Чат відкрито в головній області". */
  readonly announcements: { readonly opened: string; readonly returned: string };
  /** Optional compact control on the mobile frame while the module is not in the Stage (mini player). */
  readonly Mini?: ComponentType<{ readonly onOpenInStage: () => void }>;
}

export interface WorkspaceContextValue {
  readonly workspace: WorkspaceApi;
  readonly surfaces: readonly DockableSurface[];
  /** A quiet note in the header (e.g. "Демо-дані"), or none. */
  readonly notice?: { readonly label: string; readonly description: string };
}

export const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function useWorkspaceContext(): WorkspaceContextValue {
  const value = use(WorkspaceContext);
  if (!value) throw new Error('RIFTROOM: the Workspace is rendered outside <WorkspaceProvider>.');
  return value;
}
