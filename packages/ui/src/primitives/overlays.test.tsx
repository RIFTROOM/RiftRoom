import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ScrollArea,
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../index';

describe('Dialog', () => {
  it('opens as a modal dialog, moves focus inside and closes with Escape returning focus', async () => {
    const user = userEvent.setup();
    render(
      <Dialog>
        <DialogTrigger asChild>
          <Button>Створити плейлист</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>Новий плейлист</DialogTitle>
          <DialogDescription>Назва бачитимуть лише друзі.</DialogDescription>
          <input aria-label="Назва" />
        </DialogContent>
      </Dialog>,
    );
    const trigger = screen.getByRole('button', { name: 'Створити плейлист' });
    await user.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Новий плейлист' });
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });
});

describe('Popover', () => {
  it('toggles from the keyboard', async () => {
    const user = userEvent.setup();
    render(
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline">Деталі</Button>
        </PopoverTrigger>
        <PopoverContent>Слухають 3 друзі</PopoverContent>
      </Popover>,
    );
    screen.getByRole('button', { name: 'Деталі' }).focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Слухають 3 друзі')).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByText('Слухають 3 друзі')).toBeNull());
  });
});

describe('DropdownMenu', () => {
  it('opens with ArrowDown, navigates items and selects with Enter', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost">Дії</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem>Додати в чергу</DropdownMenuItem>
          <DropdownMenuItem onSelect={onSelect}>Поділитися</DropdownMenuItem>
          <DropdownMenuItem disabled>Видалити</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    screen.getByRole('button', { name: 'Дії' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(await screen.findByRole('menu')).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Видалити' }).getAttribute('aria-disabled')).toBe('true');

    await user.keyboard('{ArrowDown}{Enter}');
    expect(onSelect).toHaveBeenCalledOnce();
  });
});

describe('ScrollArea', () => {
  it('makes the viewport keyboard-focusable so content without controls can be scrolled', () => {
    render(
      <ScrollArea className="h-24">
        <p>Повідомлення</p>
      </ScrollArea>,
    );
    const viewport = screen.getByText('Повідомлення').closest<HTMLElement>('[data-slot="scroll-area-viewport"]');
    expect(viewport?.tabIndex).toBe(0);
  });
});

describe('Toast', () => {
  it('announces title and description, exposes an action and a labelled close button', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <ToastProvider>
        <Toast open onOpenChange={onOpenChange}>
          <ToastTitle>Запрошення в кімнату</ToastTitle>
          <ToastDescription>Марія кличе слухати разом</ToastDescription>
          <ToastAction altText="Приєднатися до кімнати">Приєднатися</ToastAction>
          <ToastClose />
        </Toast>
        <ToastViewport />
      </ToastProvider>,
    );
    expect(screen.getByText('Запрошення в кімнату')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Приєднатися' })).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Закрити' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

function TooltipHost({ container }: { container?: HTMLElement | null }) {
  return (
    <TooltipProvider>
      <Tooltip open>
        <TooltipTrigger asChild>
          <Button>Музика</Button>
        </TooltipTrigger>
        <TooltipContent container={container}>Підказка</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

describe('Tooltip', () => {
  it('portals to the body by default', () => {
    render(<TooltipHost />);
    expect(screen.getByRole('tooltip').closest('[data-testid="host"]')).toBeNull();
  });

  it('portals into the given container (so container queries can reach it)', () => {
    const host = document.createElement('div');
    host.dataset.testid = 'host';
    document.body.append(host);
    render(<TooltipHost container={host} />);
    expect(host.contains(screen.getByRole('tooltip'))).toBe(true);
    host.remove();
  });
});
