import { fireEvent, render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { AuthLayout } from './auth/AuthLayout';
import { AuthMessages, DemoCode } from './auth/AuthMessages';
import { PasswordInput } from './auth/PasswordInput';

const labels = { toggle: 'Показати пароль', capsLock: 'Увімкнено Caps Lock.' };

describe('PasswordInput', () => {
  it('toggles visibility with aria-pressed, keeps the value and the caller’s autocomplete', async () => {
    const user = userEvent.setup();
    render(
      <>
        <label htmlFor="p">Пароль</label>
        <PasswordInput id="p" autoComplete="new-password" labels={labels} />
      </>,
    );
    const input = screen.getByLabelText('Пароль');
    const toggle = screen.getByRole('button', { name: 'Показати пароль' });
    expect(input.getAttribute('type')).toBe('password');
    expect(input.getAttribute('autocomplete')).toBe('new-password');
    expect(toggle.getAttribute('aria-controls')).toBe('p');
    await user.type(input, 'secret words');
    await user.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(input.getAttribute('type')).toBe('text');
    expect((input as HTMLInputElement).value).toBe('secret words');
  });

  it('warns about Caps Lock while it is on, tied to the field, and forgets it on blur', () => {
    render(<PasswordInput id="p" aria-label="Пароль" labels={labels} aria-describedby="hint" />);
    const input = screen.getByLabelText('Пароль');
    fireEvent.keyDown(input, { key: 'A', modifierCapsLock: true });
    expect(screen.getByText('Увімкнено Caps Lock.')).toBeTruthy();
    expect(input.getAttribute('aria-describedby')).toBe('hint p-caps');
    fireEvent.blur(input);
    expect(screen.queryByText('Увімкнено Caps Lock.')).toBeNull();
    expect(input.getAttribute('aria-describedby')).toBe('hint');
  });
});

describe('AuthMessages and DemoCode', () => {
  it('both live regions are always present, empty when silent', () => {
    const { rerender } = render(<AuthMessages />);
    expect(screen.getByRole('alert').textContent).toBe('');
    expect(screen.getByRole('status').textContent).toBe('');
    rerender(<AuthMessages error="Не вдалося" status="Входимо…" />);
    expect(screen.getByRole('alert').textContent).toBe('Не вдалося');
    expect(screen.getByRole('status').textContent).toBe('Входимо…');
  });

  it('the demo code is plain, copyable text with its explanation', () => {
    render(<DemoCode label="Демокод" code="424242" description="Лист не надсилається." />);
    expect(screen.getByText('424242').tagName).toBe('SPAN');
    expect(screen.getByText('Лист не надсилається.')).toBeTruthy();
  });
});

describe('AuthLayout', () => {
  it('is the page’s main landmark, named by its h1', () => {
    render(
      <AuthLayout brand={<a href="/">RIFTROOM</a>} title="Вхід" footer={<a href="/register">Створити</a>}>
        <form />
      </AuthLayout>,
    );
    expect(screen.getByRole('main', { name: 'Вхід' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Вхід' })).toBeTruthy();
  });
});
