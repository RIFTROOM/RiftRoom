import { describe, expect, it } from 'vitest';
import { createConversation, findConversation, searchConversations, type Conversation } from '../domain/conversation';
import { draftKey, draftOf, NO_CONVERSATION, withDraft, type Drafts } from '../domain/draft';
import { conversationId, messageId, type ConversationId } from '../domain/ids';
import { createMessage } from '../domain/message';

const id = (raw: string): ConversationId => {
  const result = conversationId(raw);
  if (!result.ok) throw new Error(`fixture id ${raw}`);
  return result.value;
};

const conversation = (raw: string, title: string, preview = ''): Conversation => {
  const result = createConversation({ id: raw, title, preview, lastActivityLabel: '12:00' });
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

describe('Chat ids', () => {
  it.each(['c1', 'room_42', 'A-b', 'x'.repeat(64)])('accepts %s', (raw) => {
    expect(conversationId(raw).ok).toBe(true);
    expect(messageId(raw).ok).toBe(true);
  });

  it.each(['', 'bad id', 'c1/extra', 'ім’я', '../c1', 'x'.repeat(65), NO_CONVERSATION])('rejects %j', (raw) => {
    expect(conversationId(raw)).toEqual({ ok: false, error: 'invalid-conversation-id' });
    expect(messageId(raw)).toEqual({ ok: false, error: 'invalid-message-id' });
  });
});

describe('createConversation', () => {
  it('validates and normalises raw data', () => {
    expect(createConversation({ id: 'c1', title: '  Олексій ', preview: 'Привіт', lastActivityLabel: '14:27' })).toEqual({
      ok: true,
      value: { id: 'c1', title: 'Олексій', preview: 'Привіт', lastActivityLabel: '14:27', unreadCount: 0 },
    });
  });

  it.each([
    [{ id: 'bad id', title: 'T' }, 'invalid-conversation-id'],
    [{ id: 'c1', title: '   ' }, 'empty-title'],
    [{ id: 'c1', title: 'T', unreadCount: -1 }, 'invalid-unread-count'],
    [{ id: 'c1', title: 'T', unreadCount: 1.5 }, 'invalid-unread-count'],
    [{ id: 'c1', title: 'T', unreadCount: Number.NaN }, 'invalid-unread-count'],
  ])('refuses %j', (input, error) => {
    expect(createConversation({ preview: '', lastActivityLabel: '', ...input })).toEqual({ ok: false, error });
  });
});

describe('createMessage', () => {
  it('belongs to its conversation; own defaults to false', () => {
    const result = createMessage(id('c1'), { id: 'm1', authorName: 'Марія', text: 'Привіт', sentAtLabel: '12:03' });
    expect(result).toEqual({ ok: true, value: { id: 'm1', conversationId: 'c1', authorName: 'Марія', own: false, text: 'Привіт', sentAtLabel: '12:03' } });
  });

  it('refuses an invalid id or empty text', () => {
    expect(createMessage(id('c1'), { id: '', authorName: 'A', text: 'x', sentAtLabel: '' })).toEqual({ ok: false, error: 'invalid-message-id' });
    expect(createMessage(id('c1'), { id: 'm1', authorName: 'A', text: ' \n ', sentAtLabel: '' })).toEqual({ ok: false, error: 'empty-text' });
  });
});

describe('selection rules', () => {
  const list = [conversation('c1', 'Олексій Коваль', 'Друга сторона просто космос'), conversation('c2', 'Марія Шевчук', 'Зберемося в кімнаті')];

  it('finds the conversation a route parameter points to', () => {
    expect(findConversation(list, 'c2')?.title).toBe('Марія Шевчук');
  });

  it.each([null, 'c9', 'bad id', ''])('no conversation for %j (the Chat shows "select a conversation")', (raw) => {
    expect(findConversation(list, raw)).toBeUndefined();
  });
});

describe('searchConversations', () => {
  const list = [conversation('c1', 'Олексій Коваль', 'Друга сторона просто космос'), conversation('c2', 'Марія Шевчук', 'Зберемося в кімнаті')];

  it('an empty or blank query keeps the whole list (same reference)', () => {
    expect(searchConversations(list, '')).toBe(list);
    expect(searchConversations(list, '   ')).toBe(list);
  });

  it('matches the title or the last message, ignoring case and surrounding spaces', () => {
    expect(searchConversations(list, ' МАРІЯ ').map((c) => c.id)).toEqual(['c2']);
    expect(searchConversations(list, 'космос').map((c) => c.id)).toEqual(['c1']);
    expect(searchConversations(list, 'нікого')).toEqual([]);
  });
});

describe('drafts', () => {
  it('are isolated per conversation, with a separate slot for no conversation', () => {
    let drafts: Drafts = {};
    drafts = withDraft(drafts, draftKey(id('c1')), 'для c1');
    drafts = withDraft(drafts, draftKey(id('c2')), 'для c2');
    drafts = withDraft(drafts, draftKey(undefined), 'без розмови');
    expect(draftOf(drafts, draftKey(id('c1')))).toBe('для c1');
    expect(draftOf(drafts, draftKey(id('c2')))).toBe('для c2');
    expect(draftOf(drafts, NO_CONVERSATION)).toBe('без розмови');
    expect(draftOf(drafts, draftKey(id('c3')))).toBe('');
  });

  it('an emptied draft is removed; an unchanged one keeps the same object', () => {
    const drafts = withDraft({}, draftKey(id('c1')), 'текст');
    expect(withDraft(drafts, draftKey(id('c1')), 'текст')).toBe(drafts);
    expect(withDraft(drafts, draftKey(id('c1')), '')).toEqual({});
    const empty: Drafts = {};
    expect(withDraft(empty, draftKey(id('c2')), '')).toBe(empty);
  });
});
