import { render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChatPage, type ChatPageLabels } from './chat/ChatPage';
import type { ChatConversationItem, ChatMessageItem } from './chat/ChatParts';

const labels: ChatPageLabels = {
  title: 'Чат',
  collapse: 'Закрити чат',
  searchPlaceholder: 'Пошук розмов',
  conversations: 'Розмови',
  noConversations: 'Розмов ще немає',
  selectConversation: 'Оберіть розмову',
  noMessages: 'Повідомлень ще немає',
  messages: 'Повідомлення',
  composer: 'Повідомлення',
  composerPlaceholder: 'Напишіть повідомлення',
  send: 'Надіслати',
  unread: (count) => `${count} непрочитаних`,
  back: 'До розмов',
  loadingConversations: 'Завантаження розмов…',
  conversationsError: 'Розмови не завантажились',
  loadingMessages: 'Завантаження повідомлень…',
  messagesError: 'Повідомлення не завантажились',
  retry: 'Ще раз',
  conversationNotFound: 'Такої розмови немає',
  sendUnavailable: 'незабаром',
  sendUnavailableNote: 'Демо: надсилання з’явиться з сервером.',
};

const conversations: ChatConversationItem[] = [
  { id: 'c1', title: 'Олексій', initials: 'О', preview: 'Слухаєш?', timeLabel: '14:27', unreadCount: 2 },
  { id: 'c2', title: 'Марія', initials: 'М', preview: 'Ввечері?', timeLabel: '12:03' },
];
const messages: ChatMessageItem[] = [
  { id: 'm1', author: 'Олексій', initials: 'О', text: 'Привіт', timeLabel: '14:21' },
  { id: 'm2', author: 'Ви', initials: 'Ви', text: 'Привіт!', timeLabel: '14:22', own: true },
];

describe('ChatPage — the Chat section', () => {
  it('a page (h2) with a conversations column (search, named list) and the open conversation (h3, named log, composer)', () => {
    render(<ChatPage labels={labels} conversations={conversations} activeConversationId="c1" messages={messages} activeConversationSubtitle="Слухає Midnight Echo" />);
    const page = screen.getByRole('region', { name: 'Чат' });
    expect(within(page).getByRole('heading', { level: 2, name: 'Чат' })).toBeTruthy();
    expect(page.dataset.view).toBe('conversation');
    const list = within(page).getByRole('region', { name: 'Розмови' });
    expect(within(list).getByRole('searchbox', { name: 'Пошук розмов' })).toBeTruthy();
    expect(within(within(list).getByRole('list', { name: 'Розмови' })).getAllByRole('button')).toHaveLength(2);
    expect(within(list).getByRole('button', { name: /Олексій/ }).getAttribute('aria-current')).toBe('true');
    const thread = within(page).getByRole('region', { name: 'Олексій' });
    expect(within(thread).getByRole('heading', { level: 3, name: 'Олексій' })).toBeTruthy();
    expect(within(thread).getByText('Слухає Midnight Echo')).toBeTruthy();
    expect(within(thread).getByRole('log', { name: 'Повідомлення' }).textContent).toContain('Привіт!');
    expect(within(thread).getByRole('textbox', { name: 'Повідомлення' })).toBeTruthy();
  });

  it('without a send handler sending is honestly unavailable: disabled, named "— незабаром", explained; the draft still works', async () => {
    const user = userEvent.setup();
    const onDraftChange = vi.fn();
    render(<ChatPage labels={labels} conversations={conversations} activeConversationId="c1" messages={messages} draft="чернетка" onDraftChange={onDraftChange} />);
    const send = screen.getByRole('button', { name: 'Надіслати — незабаром' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    const field = screen.getByRole('textbox', { name: 'Повідомлення' });
    expect(field.getAttribute('aria-describedby')).toBe(screen.getByText(labels.sendUnavailableNote).id);
    await user.type(field, '!');
    expect(onDraftChange).toHaveBeenLastCalledWith('чернетка!');
  });

  it('with a send handler, Enter sends the trimmed text', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<ChatPage labels={labels} conversations={conversations} activeConversationId="c1" messages={messages} draft="  привіт " onSend={onSend} />);
    expect(screen.queryByText(labels.sendUnavailableNote)).toBeNull();
    await user.type(screen.getByRole('textbox', { name: 'Повідомлення' }), '{Enter}');
    expect(onSend).toHaveBeenCalledWith('привіт');
    // Shift + Enter is a new line; without words there is nothing to send.
    onSend.mockClear();
    await user.keyboard('{Shift>}{Enter}{/Shift}');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('list view without a conversation; selecting, back and close are callbacks', async () => {
    const user = userEvent.setup();
    const onSelectConversation = vi.fn();
    const onBack = vi.fn();
    const onClose = vi.fn();
    const { rerender } = render(<ChatPage labels={labels} conversations={conversations} onSelectConversation={onSelectConversation} onBack={onBack} onClose={onClose} />);
    expect(screen.getByRole('region', { name: 'Чат' }).dataset.view).toBe('list');
    expect(screen.getByText('Оберіть розмову')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'До розмов' })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Марія/ }));
    expect(onSelectConversation).toHaveBeenCalledWith('c2');
    rerender(<ChatPage labels={labels} conversations={conversations} activeConversationId="c2" onSelectConversation={onSelectConversation} onBack={onBack} onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'До розмов' }));
    expect(onBack).toHaveBeenCalledOnce();
    await user.click(screen.getByRole('button', { name: 'Закрити чат' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('loading, error with retry, empty, not found and messages states', async () => {
    const user = userEvent.setup();
    const onRetryConversations = vi.fn();
    const onRetryMessages = vi.fn();
    const { rerender } = render(<ChatPage labels={labels} conversations={[]} conversationsStatus="loading" />);
    expect(screen.getByText('Завантаження розмов…')).toBeTruthy();
    rerender(<ChatPage labels={labels} conversations={[]} conversationsStatus="error" onRetryConversations={onRetryConversations} />);
    await user.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Ще раз' }));
    expect(onRetryConversations).toHaveBeenCalledOnce();
    rerender(<ChatPage labels={labels} conversations={[]} />);
    expect(screen.getByText('Розмов ще немає')).toBeTruthy();
    rerender(<ChatPage labels={labels} conversations={conversations} conversationMissing />);
    expect(screen.getByText('Такої розмови немає')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Чат' }).dataset.view).toBe('conversation');
    rerender(<ChatPage labels={labels} conversations={conversations} activeConversationId="c1" messagesStatus="loading" />);
    expect(screen.getByText('Завантаження повідомлень…')).toBeTruthy();
    rerender(<ChatPage labels={labels} conversations={conversations} activeConversationId="c1" messagesStatus="error" onRetryMessages={onRetryMessages} />);
    await user.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Ще раз' }));
    expect(onRetryMessages).toHaveBeenCalledOnce();
    rerender(<ChatPage labels={labels} conversations={conversations} activeConversationId="c1" />);
    expect(screen.getByText('Повідомлень ще немає')).toBeTruthy();
  });
});
