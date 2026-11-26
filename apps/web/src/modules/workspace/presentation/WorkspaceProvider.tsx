import type { ReactNode } from 'react';
import { WorkspaceContext, type WorkspaceContextValue } from './context';

/** Hands the module instance and the registered surfaces to the Workspace view. Creates nothing. */
export function WorkspaceProvider({ value, children }: { value: WorkspaceContextValue; children: ReactNode }) {
  return <WorkspaceContext value={value}>{children}</WorkspaceContext>;
}
