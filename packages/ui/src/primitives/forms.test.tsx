import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Checkbox, Field, FieldDescription, FieldError, FieldLabel, Input, Label, Slider, Switch, Textarea } from '../index';

describe('Label + Field', () => {
  it('associates the label with its control and the error with aria-describedby', () => {
    render(
      <Field data-invalid="true">
        <FieldLabel htmlFor="email">Email</FieldLabel>
        <Input id="email" aria-invalid="true" aria-describedby="email-error" />
        <FieldDescription>Ми не показуємо email іншим.</FieldDescription>
        <FieldError id="email-error">Вкажіть коректний email</FieldError>
      </Field>,
    );
    const input = screen.getByRole('textbox', { name: 'Email' });
    expect(input.getAttribute('aria-describedby')).toBe('email-error');
    expect(screen.getByRole('alert').textContent).toBe('Вкажіть коректний email');
    expect(screen.getByRole('group').dataset.slot).toBe('field');
  });

  it('focuses the control when its Label is clicked', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Label htmlFor="nick">Нікнейм</Label>
        <Input id="nick" />
      </>,
    );
    await user.click(screen.getByText('Нікнейм'));
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Нікнейм' }));
  });
});

describe('Textarea', () => {
  it('accepts multi-line Ukrainian input and respects disabled', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Textarea aria-label="Повідомлення" />
        <Textarea aria-label="Архів" disabled />
      </>,
    );
    const message = screen.getByRole('textbox', { name: 'Повідомлення' });
    await user.type(message, 'Ґанок{Enter}їжак');
    expect((message as HTMLTextAreaElement).value).toBe('Ґанок\nїжак');
    expect(screen.getByRole('textbox', { name: 'Архів' })).toHaveProperty('disabled', true);
  });
});

describe('Checkbox and Switch', () => {
  it('toggles a checkbox with Space and reports the change', async () => {
    const user = userEvent.setup();
    const onCheckedChange = vi.fn();
    render(<Checkbox aria-label="Запам'ятати мене" onCheckedChange={onCheckedChange} />);
    const checkbox = screen.getByRole('checkbox', { name: "Запам'ятати мене" });
    checkbox.focus();
    await user.keyboard(' ');
    expect(checkbox.getAttribute('aria-checked')).toBe('true');
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });

  it('toggles a switch and ignores input while disabled', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Switch aria-label="Автовідтворення" />
        <Switch aria-label="Синхронізація" disabled />
      </>,
    );
    const on = screen.getByRole('switch', { name: 'Автовідтворення' });
    await user.click(on);
    expect(on.getAttribute('aria-checked')).toBe('true');

    const off = screen.getByRole('switch', { name: 'Синхронізація' });
    await user.click(off);
    expect(off.getAttribute('aria-checked')).toBe('false');
  });
});

describe('Slider', () => {
  it('moves with arrow keys within min / max and exposes aria values', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<Slider aria-label="Гучність" defaultValue={[50]} max={100} step={10} onValueChange={onValueChange} />);
    const thumb = screen.getByRole('slider');
    thumb.focus();
    await user.keyboard('{ArrowRight}');
    expect(thumb.getAttribute('aria-valuenow')).toBe('60');
    await user.keyboard('{End}');
    expect(thumb.getAttribute('aria-valuenow')).toBe('100');
    expect(onValueChange).toHaveBeenLastCalledWith([100]);
  });
});

describe('Slider accessible name', () => {
  it('puts aria-label on the thumb that carries role="slider"', () => {
    render(<Slider aria-label="Позиція відтворення" defaultValue={[30]} />);
    expect(screen.getByRole('slider', { name: 'Позиція відтворення' })).toBeTruthy();
  });
});
