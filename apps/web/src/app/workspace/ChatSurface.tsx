import { useStore } from 'zustand';
import { ChatWidget } from '@riftroom/ui';
import type { DockableSurfaceProps } from '../../modules/workspace';
import { useAppDependencies } from '../providers/dependencies-context';
import { chatLabels } from './workspace-copy';

/**
 * Chat as a dockable surface over demo data (until the Chat module, Stage 4.3). It remounts when it
 * moves (ADR-0006); what matters survives outside React: the active conversation is the URL, the
 * unsent drafts and the search text live in the Chat session store. Nothing is sent anywhere.
 */
export function ChatSurface({ placement, param, onOpenInStage, onReturnToDock }: DockableSurfaceProps) {
  const { workspacePreview, chatSession } = useAppDependencies();
  const drafts = useStore(chatSession, (state) => state.drafts);
  const search = useStore(chatSession, (state) => state.search);
  const active = param !== null && workspacePreview.conversations.some((c) => c.id === param) ? param : undefined;
  const inStage = placement === 'stage';
  const draftKey = active ?? '';
  return (
    <ChatWidget
      placement={placement}
      labels={chatLabels}
      conversations={workspacePreview.conversations}
      activeConversationId={inStage ? active : undefined}
      messages={active ? workspacePreview.messages[active] : undefined}
      searchValue={search}
      onSearchChange={chatSession.setSearch}
      draft={drafts[draftKey] ?? ''}
      onDraftChange={(text) => chatSession.setDraft(draftKey, text)}
      onSelectConversation={(id) => onOpenInStage(id)}
      onExpand={inStage ? undefined : () => onOpenInStage()}
      onCollapse={inStage ? onReturnToDock : undefined}
    />
  );
}
