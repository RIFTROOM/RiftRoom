import type { ReactNode } from 'react';
import { ChatProvider } from '../../modules/chat';
import { MusicProvider } from '../../modules/music';
import { SocialProvider } from '../../modules/social';
import { WorkspaceProvider, type WorkspaceContextValue } from '../../modules/workspace';
import type { AppDependencies } from '../composition/dependencies';
import { dockableSurfaces, workspaceHome, workspacePanel } from '../workspace/dockables';
import { DependenciesContext } from './dependencies-context';

const DEMO_NOTICE = {
  label: 'Демо-дані',
  description: 'Стрічка, друзі, чат і музика показують демонстраційні дані; нічого не надсилається. Ваші пости зберігаються лише на цьому пристрої до перезавантаження.',
};

/**
 * React-side providers of the app. They only expose what the composition root created; they never
 * create services themselves, so a re-mount cannot duplicate a client or a store.
 */
export function AppProviders({ dependencies, children }: { dependencies: AppDependencies; children: ReactNode }) {
  const workspace: WorkspaceContextValue = {
    workspace: dependencies.workspace,
    surfaces: dockableSurfaces,
    home: workspaceHome,
    panel: workspacePanel,
    notice: DEMO_NOTICE,
  };
  return (
    <DependenciesContext value={dependencies}>
      <ChatProvider value={dependencies.chat}>
        <MusicProvider value={dependencies.music}>
          <SocialProvider value={dependencies.social}>
            <WorkspaceProvider value={workspace}>{children}</WorkspaceProvider>
          </SocialProvider>
        </MusicProvider>
      </ChatProvider>
    </DependenciesContext>
  );
}
