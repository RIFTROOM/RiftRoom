import type { ReactNode } from 'react';
import { ChatProvider } from '../../modules/chat';
import { MusicProvider } from '../../modules/music';
import { WorkspaceProvider, type WorkspaceContextValue } from '../../modules/workspace';
import type { AppDependencies } from '../composition/dependencies';
import { dockableSurfaces } from '../workspace/dockables';
import { DependenciesContext } from './dependencies-context';

const DEMO_NOTICE = { label: 'Демо-дані', description: 'Чат і музика показують демонстраційні дані; нічого не надсилається.' };

/**
 * React-side providers of the app. They only expose what the composition root created; they never
 * create services themselves, so a re-mount cannot duplicate a client or a store.
 */
export function AppProviders({ dependencies, children }: { dependencies: AppDependencies; children: ReactNode }) {
  const workspace: WorkspaceContextValue = { workspace: dependencies.workspace, surfaces: dockableSurfaces, notice: DEMO_NOTICE };
  return (
    <DependenciesContext value={dependencies}>
      <ChatProvider value={dependencies.chat}>
        <MusicProvider value={dependencies.music}>
          <WorkspaceProvider value={workspace}>{children}</WorkspaceProvider>
        </MusicProvider>
      </ChatProvider>
    </DependenciesContext>
  );
}
