import type { ReactNode } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppBrand, House, MessageCircle, Music, NavigationSidebar, Settings, Users, WorkspaceDock, WorkspaceFrame, WorkspaceStage } from '../index';

const navItems = [
  { id: 'home', label: 'Головна', icon: House },
  { id: 'chat', label: 'Чат', icon: MessageCircle, indicator: true, indicatorLabel: 'є непрочитані' },
  { id: 'music', label: 'Музика', icon: Music },
  { id: 'friends', label: 'Друзі', icon: Users, disabled: true },
];

describe('NavigationSidebar', () => {
  it('is a named navigation landmark that marks the active item with aria-current', () => {
    render(<NavigationSidebar label="Основна навігація" items={navItems} activeId="chat" />);
    const nav = screen.getByRole('navigation', { name: 'Основна навігація' });
    expect(within(nav).getByRole('button', { name: 'Чат' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('button', { name: 'Головна' }).getAttribute('aria-current')).toBeNull();
    expect(within(nav).getByText('є непрочитані')).toBeTruthy();
  });

  it('reports selection through a callback and keeps unavailable items disabled', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(<NavigationSidebar label="Навігація" items={navItems} onNavigate={onNavigate} />);
    await user.click(screen.getByRole('button', { name: 'Музика' }));
    expect(onNavigate).toHaveBeenCalledWith('music');
    expect(screen.getByRole('button', { name: 'Друзі' })).toHaveProperty('disabled', true);
  });

  it('moves focus with arrow keys, Home and End, skipping disabled items', async () => {
    const user = userEvent.setup();
    render(
      <NavigationSidebar
        label="Навігація"
        items={navItems}
        footerItems={[{ id: 'settings', label: 'Налаштування', icon: Settings }]}
        profile={{ name: 'Тарас', initials: 'ТК', label: 'Профіль: Тарас' }}
      />,
    );
    screen.getByRole('button', { name: 'Головна' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Чат' }));
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Налаштування' }));
    await user.keyboard('{End}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Профіль: Тарас/ }));
    await user.keyboard('{Home}{ArrowUp}');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Профіль: Тарас/ }));
  });

  it('portals the rail tooltip into the navigation, inside the frame container (Stage 4.7)', async () => {
    // Portalled to <body> the tooltip's `@…/app:hidden` classes never matched: it duplicated the
    // visible labels in the wide sidebar and covered the neighbouring item on the phone bar.
    render(
      <WorkspaceFrame navigation={<NavigationSidebar label="Навігація" items={navItems} />} stage={<WorkspaceStage label="Головна область" />} />,
    );
    const nav = screen.getByRole('navigation', { name: 'Навігація' });
    within(nav).getByRole('button', { name: 'Музика' }).focus();
    const tooltip = await screen.findByRole('tooltip');
    expect(nav.contains(tooltip)).toBe(true);
    expect(tooltip.closest('[data-slot="workspace-frame"]')).not.toBeNull();
  });

  it('keeps the name of the brand where only its mark fits', () => {
    render(<NavigationSidebar label="Навігація" items={navItems} brand={<AppBrand name="RiftRoom" rail />} />);
    expect(screen.getByText('RiftRoom')).toBeTruthy();
  });

  it('renders router-agnostic links through renderLink', () => {
    render(
      <NavigationSidebar
        label="Навігація"
        items={[{ id: 'home', label: 'Головна', icon: House, href: '/' }]}
        activeId="home"
        renderLink={({ item, children, ...props }) => (
          <a {...props} href={`#app${item.href}`} data-router-link="">
            {children}
          </a>
        )}
      />,
    );
    const link = screen.getByRole('link', { name: 'Головна' });
    expect(link.getAttribute('href')).toBe('#app/');
    expect(link.getAttribute('aria-current')).toBe('page');
    expect(link.hasAttribute('data-router-link')).toBe(true);
  });
});

const frame = (dock?: ReactNode) => <WorkspaceFrame navigation={<nav />} dock={dock} stage={<WorkspaceStage label="Головна область" />} player={<section aria-label="Плеєр" />} />;

describe('WorkspaceFrame, Dock and Stage', () => {
  it('composes the slots into landmarks without deciding their content', () => {
    render(
      <WorkspaceFrame
        navigation={<NavigationSidebar label="Навігація" items={navItems} />}
        dock={
          <WorkspaceDock label="Віджети">
            <p>друзі</p>
          </WorkspaceDock>
        }
        stage={<WorkspaceStage label="Головна область" />}
      />,
    );
    expect(screen.getByRole('navigation', { name: 'Навігація' })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Віджети' }).textContent).toBe('друзі');
    expect(screen.getByRole('main', { name: 'Головна область' }).dataset.mode).toBe('empty');
  });

  it('makes room for the context panel only when there is one', () => {
    const { container, rerender } = render(frame());
    const geometry = container.querySelector<HTMLElement>('[data-app-frame]')!;
    expect(geometry.dataset['dock']).toBe('false');
    // The widgets are placed against the element that has the geometry, the player among them.
    expect(screen.getByRole('region', { name: 'Плеєр' }).parentElement).toBe(geometry);
    rerender(frame(<p>друзі</p>));
    expect(geometry.dataset['dock']).toBe('true');
  });

  it('the Stage is transparent: empty or with content it paints no background of its own', () => {
    const { rerender } = render(<WorkspaceStage label="Головна область" />);
    expect(screen.getByRole('main').dataset.mode).toBe('empty');
    expect(screen.getByRole('main').className).not.toMatch(/\bbg-/);
    rerender(
      <WorkspaceStage label="Головна область">
        <p>Розгорнутий чат</p>
      </WorkspaceStage>,
    );
    expect(screen.getByRole('main').dataset.mode).toBe('content');
  });
});
