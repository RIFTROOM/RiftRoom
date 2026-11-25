import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  Avatar,
  AvatarFallback,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Separator,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../index';

describe('Button', () => {
  it('renders a native button with the default variant and semantic token classes', () => {
    render(<Button>Увійти</Button>);
    const button = screen.getByRole('button', { name: 'Увійти' });
    expect(button.dataset.variant).toBe('default');
    expect(button.className).toContain('bg-primary');
    expect(button.className).toContain('text-primary-foreground');
  });

  it('switches variant and size through props', () => {
    render(
      <Button variant="destructive" size="sm">
        Видалити
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Видалити' });
    expect(button.dataset.variant).toBe('destructive');
    expect(button.dataset.size).toBe('sm');
    expect(button.className).toContain('bg-destructive');
  });

  it('renders its child element when asChild is set (Radix Slot)', () => {
    render(
      <Button asChild>
        <a href="/rooms">Кімнати</a>
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'Кімнати' });
    expect(link.getAttribute('href')).toBe('/rooms');
    expect(link.dataset.slot).toBe('button');
  });
});

describe('Input', () => {
  it('forwards native attributes and exposes the invalid state', () => {
    render(<Input aria-label="Email" type="email" autoComplete="email" aria-invalid="true" />);
    const input = screen.getByRole('textbox', { name: 'Email' });
    expect(input.getAttribute('autocomplete')).toBe('email');
    expect(input.getAttribute('aria-invalid')).toBe('true');
  });
});

describe('Card, Badge, Separator, Avatar', () => {
  it('composes a card with title and badge', () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Зараз грає</CardTitle>
        </CardHeader>
        <CardContent>
          <Badge variant="secondary">Live</Badge>
        </CardContent>
      </Card>,
    );
    expect(screen.getByText('Зараз грає').dataset.slot).toBe('card-title');
    expect(screen.getByText('Live').dataset.variant).toBe('secondary');
  });

  it('renders a decorative separator without a separator role by default', () => {
    const { container } = render(
      <>
        <Separator />
        <Separator decorative={false} orientation="vertical" />
      </>,
    );
    expect(container.querySelectorAll('[data-slot="separator"]')).toHaveLength(2);
    expect(screen.getByRole('separator').getAttribute('aria-orientation')).toBe('vertical');
  });

  it('shows the avatar fallback while there is no loaded image', () => {
    render(
      <Avatar>
        <AvatarFallback>ТК</AvatarFallback>
      </Avatar>,
    );
    expect(screen.getByText('ТК')).toBeTruthy();
  });
});

describe('Tooltip', () => {
  it('renders tooltip content with the tooltip role when open', () => {
    render(
      <TooltipProvider>
        <Tooltip defaultOpen>
          <TooltipTrigger>Чат</TooltipTrigger>
          <TooltipContent>Відкрити чат у головній області</TooltipContent>
        </Tooltip>
      </TooltipProvider>,
    );
    expect(screen.getByRole('tooltip').textContent).toBe('Відкрити чат у головній області');
  });
});
