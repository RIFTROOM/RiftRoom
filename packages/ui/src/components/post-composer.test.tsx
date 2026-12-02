import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { PostComposer, type ComposerAttachmentItem, type PostComposerLabels } from './feed/PostComposer';

const labels: PostComposerLabels = {
  region: 'Нова публікація',
  placeholder: 'Що у вас нового?',
  attachTrack: 'Додати поточний трек',
  attachTrackUnavailable: 'Немає поточного треку',
  attachImage: 'Додати демо-зображення',
  removeAttachment: 'Прибрати вкладення',
  publish: 'Опублікувати',
  cancel: 'Скасувати',
  scope: 'Лише на цьому пристрої',
  errors: { 'empty-post': 'Напишіть щось.', 'too-long': 'Задовгий текст.' },
  remaining: (n) => `Залишилось: ${n}`,
  published: 'Пост додано',
};

const TRACK: ComposerAttachmentItem = { kind: 'track', title: 'Midnight Echo', artist: 'Ambient Session', durationLabel: '6:21' };

/** A tiny controlled host: the real validation lives in the Social use cases; here only "empty". */
function Host({ onPublished = vi.fn(), canAttachTrack = true }: { onPublished?: (text: string) => void; canAttachTrack?: boolean }) {
  const [value, setValue] = useState('');
  const [attachment, setAttachment] = useState<ComposerAttachmentItem | null>(null);
  const [error, setError] = useState<'empty-post' | null>(null);
  const [announcement, setAnnouncement] = useState('');
  return (
    <PostComposer
      labels={labels}
      viewerInitials="Г"
      value={value}
      onChange={(text) => {
        setValue(text);
        setError(null);
      }}
      attachment={attachment}
      canAttachTrack={canAttachTrack}
      onAttachTrack={() => setAttachment(TRACK)}
      onAttachImage={() => setAttachment({ kind: 'image', alt: 'Демо-зображення', seed: 1 })}
      onRemoveAttachment={() => setAttachment(null)}
      onPublish={() => {
        if (value.trim() === '' && !attachment) {
          setError('empty-post');
          return false;
        }
        onPublished(value);
        setValue('');
        setAttachment(null);
        setAnnouncement(labels.published);
        return true;
      }}
      onCancel={() => {
        setValue('');
        setAttachment(null);
      }}
      error={error}
      maxLength={2000}
      announcement={announcement}
    />
  );
}

describe('PostComposer', () => {
  it('a named region with the avatar and "Що у вас нового?"; it says where posts go', () => {
    render(<Host />);
    expect(screen.getByRole('region', { name: 'Нова публікація' })).toBeTruthy();
    const field = screen.getByRole('textbox', { name: 'Що у вас нового?' });
    expect(field.getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText('Лише на цьому пристрої')).toBeTruthy();
  });

  it('an empty post is not published: the error is announced, tied to the field, focus stays in it', async () => {
    const user = userEvent.setup();
    const onPublished = vi.fn();
    render(<Host onPublished={onPublished} />);
    await user.click(screen.getByRole('button', { name: 'Опублікувати' }));
    expect(onPublished).not.toHaveBeenCalled();
    const field = screen.getByRole('textbox', { name: 'Що у вас нового?' });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Напишіть щось.');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-describedby')).toContain(alert.id);
    expect(document.activeElement).toBe(field);
    await user.type(field, 'а');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(field.getAttribute('aria-invalid')).toBeNull();
  });

  it('publishes with the button or Ctrl+Enter, resets, keeps focus and announces', async () => {
    const user = userEvent.setup();
    const onPublished = vi.fn();
    render(<Host onPublished={onPublished} />);
    const field = screen.getByRole('textbox', { name: 'Що у вас нового?' }) as HTMLTextAreaElement;
    await user.type(field, 'Привіт');
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(onPublished).toHaveBeenCalledWith('Привіт');
    expect(field.value).toBe('');
    expect(document.activeElement).toBe(field);
    expect(screen.getByTestId('composer-announcer').textContent).toBe('Пост додано');
  });

  it('attach the current track or a demo image; remove returns focus to the field; cancel resets', async () => {
    const user = userEvent.setup();
    render(<Host />);
    await user.click(screen.getByRole('button', { name: 'Додати поточний трек' }));
    expect(screen.getByText('Midnight Echo')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Прибрати вкладення' }));
    expect(screen.queryByText('Midnight Echo')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
    expect(screen.queryByRole('button', { name: 'Скасувати' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Додати демо-зображення' }));
    expect(screen.getByText('Демо-зображення')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Скасувати' }));
    expect(screen.queryByText('Демо-зображення')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
  });

  it('without a current track the action is disabled and says why', () => {
    render(<Host canAttachTrack={false} />);
    const button = screen.getByRole('button', { name: 'Додати поточний трек — Немає поточного треку' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
  });
});
