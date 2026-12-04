import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
  Ellipsis,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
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
  TooltipTrigger,
} from '@riftroom/ui';
import { expect, userEvent, waitFor, within } from 'storybook/test';

const meta = {
  title: 'Components/Overlays',
  parameters: { layout: 'centered' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const page = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);

export const DialogStory: Story = {
  name: 'Dialog',
  render: () => (
    <Dialog>
      <DialogTrigger asChild>
        <Button>Новий плейлист</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Новий плейлист</DialogTitle>
          <DialogDescription>Назву побачать друзі, яким ви його покажете.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor="playlist-name">Назва</Label>
          <Input id="playlist-name" defaultValue="Нічні сесії" />
        </div>
        <DialogFooter>
          <Button>Створити</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
  play: async ({ canvas, canvasElement }) => {
    const trigger = canvas.getByRole('button', { name: 'Новий плейлист' });
    await userEvent.click(trigger);
    const dialog = await page(canvasElement).findByRole('dialog', { name: 'Новий плейлист' });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};

export const PopoverStory: Story = {
  name: 'Popover',
  render: () => (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">Хто слухає</Button>
      </PopoverTrigger>
      {/* PopoverContent has role="dialog", which needs an accessible name: point it at the title. */}
      <PopoverContent aria-labelledby="popover-room-title">
        <PopoverHeader>
          <PopoverTitle id="popover-room-title">Кімната «Нічні сесії»</PopoverTitle>
          <PopoverDescription>Зараз слухають 3 друзі.</PopoverDescription>
        </PopoverHeader>
      </PopoverContent>
    </Popover>
  ),
  play: async ({ canvas, canvasElement }) => {
    canvas.getByRole('button', { name: 'Хто слухає' }).focus();
    await userEvent.keyboard('{Enter}');
    const text = await page(canvasElement).findByText('Зараз слухають 3 друзі.');
    // Wait for the fade-in (tw-animate) to finish before asserting visibility.
    await waitFor(() => expect(text).toBeVisible());
  },
};

export const DropdownMenuStory: Story = {
  name: 'DropdownMenu',
  render: () => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Дії з треком">
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        <DropdownMenuLabel>Midnight Echo</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem>
          Додати в чергу <DropdownMenuShortcut>Q</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem>Поділитися в чаті</DropdownMenuItem>
        <DropdownMenuItem disabled>Завантажити</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">Прибрати з плейлиста</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ),
  play: async ({ canvas, canvasElement }) => {
    canvas.getByRole('button', { name: 'Дії з треком' }).focus();
    await userEvent.keyboard('{ArrowDown}');
    const menu = await page(canvasElement).findByRole('menu');
    await expect(within(menu).getByRole('menuitem', { name: 'Завантажити' })).toHaveAttribute('aria-disabled', 'true');
    // Escape closes the menu and returns focus to the trigger.
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(page(canvasElement).queryByRole('menu')).toBeNull());
    await expect(canvas.getByRole('button', { name: 'Дії з треком' })).toHaveFocus();
  },
};

export const TooltipStory: Story = {
  name: 'Tooltip',
  render: () => (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost">Розгорнути</Button>
      </TooltipTrigger>
      <TooltipContent>Відкрити чат у головній області</TooltipContent>
    </Tooltip>
  ),
  play: async ({ canvas, canvasElement }) => {
    await userEvent.hover(canvas.getByRole('button', { name: 'Розгорнути' }));
    await expect(await page(canvasElement).findByRole('tooltip')).toHaveTextContent('Відкрити чат у головній області');
  },
};

export const ScrollAreaStory: Story = {
  name: 'ScrollArea',
  render: () => (
    <ScrollArea className="h-56 w-72 rounded-lg border bg-surface-1">
      <ol className="p-4 text-body">
        {Array.from({ length: 20 }, (_, index) => (
          <li key={index} className="border-b py-2 last:border-0">
            {index + 1}. Трек у черзі
          </li>
        ))}
      </ol>
    </ScrollArea>
  ),
};

function ToastDemo() {
  const [open, setOpen] = useState(true);
  return (
    <ToastProvider>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Показати сповіщення
      </Button>
      <Toast open={open} onOpenChange={setOpen} duration={1_000_000}>
        <ToastTitle>Запрошення в кімнату</ToastTitle>
        <ToastDescription>Марія кличе слухати «Нічні сесії».</ToastDescription>
        <ToastAction altText="Приєднатися до кімнати «Нічні сесії»">Приєднатися</ToastAction>
        <ToastClose />
      </Toast>
      <ToastViewport />
    </ToastProvider>
  );
}

/** Radix Toast (CSP-safe, no style injection). Only for events that need an action (DESIGN §5.7). */
export const ToastStory: Story = {
  name: 'Toast',
  render: () => <ToastDemo />,
  play: async ({ canvasElement }) => {
    const body = page(canvasElement);
    await expect(await body.findByText('Запрошення в кімнату')).toBeVisible();
    await userEvent.click(body.getByRole('button', { name: 'Закрити' }));
    await waitFor(() => expect(body.queryByText('Запрошення в кімнату')).toBeNull());
  },
};
