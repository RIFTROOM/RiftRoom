import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  ChatWidget,
  House,
  MessageCircle,
  Music,
  MusicMiniPlayer,
  MusicWidget,
  NavigationSidebar,
  Settings,
  Users,
  WorkspaceDock,
  WorkspaceDockItem,
  WorkspaceFrame,
  WorkspaceStage,
  type ChatConversationItem,
  type ChatWidgetLabels,
  type MusicTrackItem,
  type MusicWidgetLabels,
} from '../index';

const navItems = [
  { id: 'home', label: 'Головна', icon: House },
  { id: 'chat', label: 'Чат', icon: MessageCircle, indicator: true, indicatorLabel: 'є непрочитані' },
  { id: 'music', label: 'Музика', icon: Music },
  { id: 'friends', label: 'Друзі', icon: Users, disabled: true },
];

const chatLabels: ChatWidgetLabels = {
  title: 'Чат',
  expand: 'Відкрити чат у головній області',
  collapse: 'Повернути чат на бічну панель',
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
};

const conversations: ChatConversationItem[] = [
  { id: 'c1', title: 'Олексій', initials: 'ОК', preview: 'Слухаєш цей альбом?', timeLabel: '14:27', unreadCount: 2 },
  { id: 'c2', title: 'Марія', initials: 'МШ', preview: 'Можемо ввечері зібратися', timeLabel: '12:03' },
];

const musicLabels: MusicWidgetLabels = {
  title: 'Музика',
  expand: 'Відкрити музику в головній області',
  collapse: 'Повернути музику на бічну панель',
  nowPlaying: 'Зараз грає',
  nothingPlaying: 'Нічого не грає',
  nothingPlayingHint: 'Оберіть трек',
  play: 'Відтворити',
  pause: 'Пауза',
  previous: 'Попередній трек',
  next: 'Наступний трек',
  like: 'Вподобати',
  shuffle: 'Перемішати',
  repeat: 'Повтор',
  position: 'Позиція відтворення',
  positionValue: (position, duration) => `${position} з ${duration}`,
  upNext: 'Далі',
};

const track: MusicTrackItem = { id: 't1', title: 'Midnight Echo', artist: 'Ambient Session', durationLabel: '6:21' };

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
    // Portalled to <body> the tooltip's `@…/workspace:hidden` classes never matched: it duplicated the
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

describe('WorkspaceFrame, Dock and Stage', () => {
  it('composes the slots into landmarks without deciding their content', () => {
    render(
      <WorkspaceFrame
        background={<div data-testid="rift" />}
        navigation={<NavigationSidebar label="Навігація" items={navItems} />}
        dock={
          <WorkspaceDock label="Віджети">
            <WorkspaceDockItem>chat</WorkspaceDockItem>
            <WorkspaceDockItem size="natural">music</WorkspaceDockItem>
          </WorkspaceDock>
        }
        stage={<WorkspaceStage label="Головна область" />}
      />,
    );
    expect(screen.getByRole('navigation', { name: 'Навігація' })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'Віджети' }).dataset.layout).toBe('shared');
    expect(screen.getByRole('main', { name: 'Головна область' }).dataset.mode).toBe('empty');
    // The background is a decorative layer under every area: hidden from assistive technology,
    // never a pointer target, outside the landmarks.
    const layer = screen.getByTestId('rift').closest<HTMLElement>('[data-slot="workspace-background"]');
    expect(layer?.getAttribute('aria-hidden')).toBe('true');
    expect(layer?.className).toContain('pointer-events-none');
    expect(layer?.closest('main, nav, aside, header')).toBeNull();
    expect(layer?.nextElementSibling?.contains(screen.getByRole('main'))).toBe(true);
  });

  it('names the navigation and mini-player cells (the phone hides them while a text field has focus)', () => {
    render(
      <WorkspaceFrame
        navigation={<NavigationSidebar label="Навігація" items={navItems} />}
        stage={<WorkspaceStage label="Головна область" />}
        miniPlayer={<MusicMiniPlayer label="Міні-плеєр" labels={musicLabels} track={track} />}
      />,
    );
    const frame = document.querySelector('[data-slot="workspace-frame"]');
    expect(frame?.querySelector('[data-slot="workspace-navigation"]')?.contains(screen.getByRole('navigation'))).toBe(true);
    expect(frame?.querySelector('[data-slot="workspace-mini-player"]')?.textContent).toContain('Midnight Echo');
  });

  it('the background stays the same element while the areas change', () => {
    const background = <div data-testid="rift" />;
    const nav = <NavigationSidebar label="Навігація" items={navItems} />;
    const { rerender } = render(<WorkspaceFrame background={background} navigation={nav} stage={<WorkspaceStage label="Головна область" />} />);
    const before = screen.getByTestId('rift');
    rerender(<WorkspaceFrame background={background} navigation={nav} stage={<WorkspaceStage label="Головна область"><p>Чат</p></WorkspaceStage>} />);
    expect(screen.getByTestId('rift')).toBe(before);
  });

  it('switches the Dock to the full layout with a single widget', () => {
    render(
      <WorkspaceDock label="Віджети">
        <WorkspaceDockItem size="natural">music</WorkspaceDockItem>
      </WorkspaceDock>,
    );
    expect(screen.getByRole('complementary', { name: 'Віджети' }).dataset.layout).toBe('full');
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

describe('ChatWidget', () => {
  it('dock-shared: titled region, search, conversations with unread text and an expand action', async () => {
    const user = userEvent.setup();
    const onExpand = vi.fn();
    const onSelectConversation = vi.fn();
    render(
      <ChatWidget
        placement="dock-shared"
        labels={chatLabels}
        conversations={conversations}
        activeConversationId="c2"
        onExpand={onExpand}
        onSelectConversation={onSelectConversation}
      />,
    );
    const region = screen.getByRole('region', { name: 'Чат' });
    expect(within(region).getByRole('searchbox', { name: 'Пошук розмов' })).toBeTruthy();
    expect(within(region).getByText('2 непрочитаних')).toBeTruthy();
    expect(within(region).getByRole('button', { name: /Марія/ }).getAttribute('aria-current')).toBe('true');

    await user.click(within(region).getByRole('button', { name: /Олексій/ }));
    expect(onSelectConversation).toHaveBeenCalledWith('c1');
    await user.click(within(region).getByRole('button', { name: chatLabels.expand }));
    expect(onExpand).toHaveBeenCalledOnce();
  });

  it('shows the empty state without conversations', () => {
    render(<ChatWidget placement="dock-full" labels={chatLabels} conversations={[]} />);
    expect(screen.getByText('Розмов ще немає')).toBeTruthy();
  });

  it('stage: message log, Enter sends, Shift+Enter adds a line, empty drafts cannot be sent', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(
      <ChatWidget
        placement="stage"
        labels={chatLabels}
        conversations={conversations}
        activeConversationId="c1"
        messages={[{ id: 'm1', author: 'Олексій', initials: 'ОК', text: 'Слухаєш цей альбом?', timeLabel: '14:27' }]}
        onCollapse={vi.fn()}
        onSend={onSend}
      />,
    );
    expect(screen.getByRole('log', { name: 'Повідомлення' }).textContent).toContain('Олексій: Слухаєш цей альбом?');
    expect(screen.getByRole('button', { name: chatLabels.collapse })).toBeTruthy();

    const send = screen.getByRole('button', { name: 'Надіслати' });
    expect(send).toHaveProperty('disabled', true);
    const composer = screen.getByRole('textbox', { name: 'Повідомлення' });
    await user.type(composer, 'Так!{Shift>}{Enter}{/Shift}Ґрає чудово{Enter}');
    expect(onSend).toHaveBeenCalledWith('Так!\nҐрає чудово');
    expect((composer as HTMLTextAreaElement).value).toBe('');
  });

  it('stage: asks to pick a conversation when none is active', () => {
    render(<ChatWidget placement="stage" labels={chatLabels} conversations={conversations} />);
    expect(screen.getByText('Оберіть розмову')).toBeTruthy();
  });
});

describe('MusicWidget', () => {
  it('dock-shared: track info, accessible position and callbacks for every control', async () => {
    const user = userEvent.setup();
    const onPlayPause = vi.fn();
    const onNext = vi.fn();
    render(
      <MusicWidget
        placement="dock-shared"
        labels={musicLabels}
        track={track}
        isPlaying
        progress={44}
        positionLabel="2:48"
        durationLabel="6:21"
        onPlayPause={onPlayPause}
        onNext={onNext}
        onPrevious={vi.fn()}
        onSeek={vi.fn()}
      />,
    );
    const region = screen.getByRole('region', { name: 'Музика' });
    expect(within(region).getByText('Midnight Echo')).toBeTruthy();
    expect(within(region).getByRole('slider', { name: 'Позиція відтворення' }).getAttribute('aria-valuetext')).toBe('2:48 з 6:21');

    await user.click(within(region).getByRole('button', { name: 'Пауза' }));
    await user.click(within(region).getByRole('button', { name: 'Наступний трек' }));
    expect(onPlayPause).toHaveBeenCalledOnce();
    expect(onNext).toHaveBeenCalledOnce();
    // Shuffle / repeat are not offered when the app does not support them (no fake controls).
    expect(within(region).queryByRole('button', { name: 'Перемішати' })).toBeNull();
  });

  it('disables every control when nothing is playing', () => {
    render(<MusicWidget placement="dock-shared" labels={musicLabels} track={null} onPlayPause={vi.fn()} onNext={vi.fn()} />);
    expect(screen.getByText('Нічого не грає')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Відтворити' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Наступний трек' })).toHaveProperty('disabled', true);
  });

  it('stage / dock-full: queue under an "up next" heading, toggles expose aria-pressed', async () => {
    const user = userEvent.setup();
    const onToggleShuffle = vi.fn();
    render(
      <MusicWidget
        placement="stage"
        labels={musicLabels}
        track={track}
        queue={[{ id: 't2', title: 'Northern Lights', artist: 'Glasshouse', durationLabel: '4:05' }]}
        shuffle
        onToggleShuffle={onToggleShuffle}
        onPlayPause={vi.fn()}
      />,
    );
    expect(screen.getByRole('list', { name: 'Далі' }).textContent).toContain('Northern Lights');
    const shuffle = screen.getByRole('button', { name: 'Перемішати' });
    expect(shuffle.getAttribute('aria-pressed')).toBe('true');
    await user.click(shuffle);
    expect(onToggleShuffle).toHaveBeenCalledOnce();
  });

  it('mini player: a labelled region with the track (opens Music) and play / pause only, on 44 px targets', async () => {
    const user = userEvent.setup();
    const onPlayPause = vi.fn();
    const onOpen = vi.fn();
    render(<MusicMiniPlayer label="Міні-плеєр" labels={musicLabels} track={track} onPlayPause={onPlayPause} onOpen={onOpen} />);
    const region = screen.getByRole('region', { name: 'Міні-плеєр' });
    const play = within(region).getByRole('button', { name: 'Відтворити' });
    await user.click(play);
    expect(onPlayPause).toHaveBeenCalledOnce();
    // The name of the open control is the action plus the visible track (WCAG 2.5.3).
    await user.click(within(region).getByRole('button', { name: 'Відкрити музику в головній області: Midnight Echo Ambient Session' }));
    expect(onOpen).toHaveBeenCalledOnce();
    expect(within(region).getAllByRole('button')).toHaveLength(2);
    expect(play.className).toContain('size-11');
  });
});
