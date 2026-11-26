import { ChatWidget } from '@riftroom/ui';
import type { DockableSurfaceProps } from '../../modules/workspace';
import { useAppDependencies } from '../providers/dependencies-context';
import { chatLabels } from './workspace-copy';

/**
 * Chat as a dockable surface over demo data (until the Chat module, Stage 4.3). Picking a
 * conversation opens it in the Stage (`/chat/:conversationId`); nothing is sent anywhere.
 */
export function ChatSurface({ placement, param, onOpenInStage, onReturnToDock }: DockableSurfaceProps) {
  const { workspacePreview } = useAppDependencies();
  const active = param !== null && workspacePreview.conversations.some((c) => c.id === param) ? param : undefined;
  const inStage = placement === 'stage';
  return (
    <ChatWidget
      placement={placement}
      labels={chatLabels}
      conversations={workspacePreview.conversations}
      activeConversationId={inStage ? active : undefined}
      messages={active ? workspacePreview.messages[active] : undefined}
      onSelectConversation={(id) => onOpenInStage(id)}
      onExpand={inStage ? undefined : () => onOpenInStage()}
      onCollapse={inStage ? onReturnToDock : undefined}
    />
  );
}
