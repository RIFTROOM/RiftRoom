import { useMemo, type ReactNode } from 'react';
import { AuthProvider, useAuthSession } from '../../modules/auth';
import { ChatProvider } from '../../modules/chat';
import { MusicProvider } from '../../modules/music';
import { SocialProvider } from '../../modules/social';
import { WorkspaceProvider, type WorkspaceContextValue } from '../../modules/workspace';
import type { AppDependencies } from '../composition/dependencies';
import { toWorkspaceAccount } from '../workspace/account';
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
  return (
    <DependenciesContext value={dependencies}>
      <AuthProvider value={dependencies.auth}>
        <ChatProvider value={dependencies.chat}>
          <MusicProvider value={dependencies.music}>
            <SocialProvider value={dependencies.social}>
              <WorkspaceWithAccount dependencies={dependencies}>{children}</WorkspaceWithAccount>
            </SocialProvider>
          </MusicProvider>
        </ChatProvider>
      </AuthProvider>
    </DependenciesContext>
  );
}

/**
 * The Workspace context with the signed-in profile from Auth (the Workspace never imports Auth — F7).
 * Re-created only when the session changes (sign-in, sign-out), never on navigation.
 */
function WorkspaceWithAccount({ dependencies, children }: { dependencies: AppDependencies; children: ReactNode }) {
  const { status, session } = useAuthSession();
  const account = useMemo(() => toWorkspaceAccount(status, session), [status, session]);
  const workspace = useMemo<WorkspaceContextValue>(
    () => ({
      workspace: dependencies.workspace,
      surfaces: dockableSurfaces,
      home: workspaceHome,
      panel: workspacePanel,
      notice: DEMO_NOTICE,
      account,
    }),
    [dependencies.workspace, account],
  );
  return <WorkspaceProvider value={workspace}>{children}</WorkspaceProvider>;
}
