import { fireEvent, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  AppBackdrop,
  Equalizer,
  House,
  LyricsText,
  Menu,
  MusicDialog,
  MusicNameForm,
  MusicSearch,
  MusicShell,
  MusicSidebar,
  MusicTabs,
  MusicToast,
  NavigationStrip,
  QueueList,
  SoundEffects,
  TrackGrid,
  TrackList,
  type EqualizerLabels,
  type MusicLinks,
  type MusicSection,
  type TrackListLabels,
  type TrackRowItem,
} from '../index';
import { COVER_BRIGHTNESS_LIMIT, coverDimming } from './shell/backdrop';
import { heightToLevel, levelToShare, PLOT } from './music/equalizer-graph';

const labels: TrackListLabels = {
  play: 'Відтворити',
  pause: 'Пауза',
  likeTrack: (title) => `Вподобати: ${title}`,
  trackActions: (title) => `Дії: ${title}`,
  moveUp: (title) => `Вище: ${title}`,
  moveDown: (title) => `Нижче: ${title}`,
  removeFromQueue: (title) => `Прибрати: ${title}`,
};
const item = (id: string, more: Partial<TrackRowItem> = {}): TrackRowItem => ({ id, title: `Трек ${id}`, artist: 'Synth', durationLabel: '0:30', liked: false, ...more });
const links = (): MusicLinks => ({ hrefOf: (view) => `/music/${view}`, open: vi.fn() });
const sections: MusicSection[] = [
  { view: 'home', label: 'Головна', icon: House },
  { view: 'library', label: 'Медіатека', icon: House },
];

describe('lists of tracks', () => {
  it('a row plays, likes and opens the actions of its own track; the current one is marked', async () => {
    const user = userEvent.setup();
    const [onPlay, onLike, onMore] = [vi.fn(), vi.fn(), vi.fn()];
    render(<TrackList label="Треки" tracks={[item('a', { genre: 'Ambient' }), item('b', { liked: true })]} current={{ id: 'b', isPlaying: true }} labels={labels} onPlay={onPlay} onLike={onLike} onMore={onMore} />);
    const list = within(screen.getByRole('list', { name: 'Треки' }));
    await user.click(list.getByRole('button', { name: 'Відтворити: Трек a Synth' }));
    expect(onPlay).toHaveBeenCalledWith('a');
    expect(list.getByRole('button', { name: 'Пауза: Трек b Synth' }).getAttribute('aria-current')).toBe('true');
    const like = list.getByRole('button', { name: 'Вподобати: Трек b' });
    expect(like.getAttribute('aria-pressed')).toBe('true');
    await user.click(like);
    expect(onLike).toHaveBeenCalledWith('b');
    await user.click(list.getByRole('button', { name: 'Дії: Трек a' }));
    expect(onMore).toHaveBeenCalledWith('a');
    expect(list.getByText('Ambient')).toBeTruthy();
  });

  it('covers are pressed the same way', async () => {
    const user = userEvent.setup();
    const onPlay = vi.fn();
    render(
      <>
        <h3 id="for-you">Для тебе</h3>
        <TrackGrid labelledBy="for-you" tracks={[item('a'), item('b')]} current={{ id: 'a', isPlaying: false }} labels={labels} onPlay={onPlay} />
      </>,
    );
    const grid = within(screen.getByRole('list', { name: 'Для тебе' }));
    expect(grid.getByRole('button', { name: 'Відтворити: Трек a Synth' }).getAttribute('aria-current')).toBe('true');
    await user.click(grid.getByRole('button', { name: 'Відтворити: Трек b Synth' }));
    expect(onPlay).toHaveBeenCalledWith('b');
  });
});

/** Entries q1…q4 of tracks 1…4; the second one plays. */
function Queue({ onLike }: { onLike: (id: string) => void }) {
  const [rows, setRows] = useState(['1', '2', '3', '4'].map((id) => item(`q${id}`, { title: `Трек ${id}`, trackId: id })));
  return (
    <QueueList
      label="Черга"
      tracks={rows}
      current={{ id: 'q2', isPlaying: true }}
      labels={labels}
      onPlay={vi.fn()}
      onLike={onLike}
      onMove={(id, step) =>
        setRows((before) => {
          const from = before.findIndex((row) => row.id === id);
          return before.toSpliced(from, 1).toSpliced(from + step, 0, before[from]!);
        })
      }
      onRemove={(id) => setRows((before) => before.filter((row) => row.id !== id))}
    />
  );
}

const enabled = (name: string) => !(screen.getByRole('button', { name }) as HTMLButtonElement).disabled;
const order = () => screen.getAllByRole('listitem').map((row) => /Трек (\d)/.exec(row.textContent)![1]).join('');

describe('the queue', () => {
  it('only what comes next can be moved; what plays cannot be removed; a like is about the track, not the entry', async () => {
    const user = userEvent.setup();
    const onLike = vi.fn();
    render(<Queue onLike={onLike} />);
    expect(['1', '2', '3', '4'].map((id) => enabled(`Вище: Трек ${id}`))).toEqual([false, false, false, true]);
    expect(['1', '2', '3', '4'].map((id) => enabled(`Нижче: Трек ${id}`))).toEqual([false, false, true, false]);
    expect(['1', '2', '3', '4'].map((id) => enabled(`Прибрати: Трек ${id}`))).toEqual([true, false, true, true]);
    await user.click(screen.getByRole('button', { name: 'Вподобати: Трек 3' }));
    expect(onLike).toHaveBeenCalledWith('3');
  });

  it('keeps the keyboard focus through a move and a removal', async () => {
    const user = userEvent.setup();
    render(<Queue onLike={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Вище: Трек 4' }));
    expect(order()).toBe('1243');
    // It is the first of the next ones now, "up" is off: the focus goes to "down" of the same track.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Нижче: Трек 4' }));
    await user.click(screen.getByRole('button', { name: 'Прибрати: Трек 4' }));
    expect(order()).toBe('123');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Прибрати: Трек 3' }));
  });
});

const shell = () => (
  <MusicShell
    label="Головна область"
    title="Музика"
    sidebar={<MusicSidebar label="Розділи музики" brand="RiftRoom" homeView="home" sections={sections} footerSections={[]} current="library" links={links()} playlistsLabel="Плейлисти" playlists={[{ id: 'p', title: 'Вечір', view: 'playlist-p' }]} createLabel="Створити плейлист" onCreate={vi.fn()} />}
    search={<MusicSearch label="Пошук треків" placeholder="Пошук" value="" onChange={vi.fn()} />}
    appNavigation={<NavigationStrip label="Основна навігація" items={[{ id: 'music', label: 'Музика', icon: House }]} activeId="music" renderLink={({ item: { id }, children, ...link }) => <a key={id} href="/music" {...link}>{children}</a>} />}
    player={<section aria-label="Плеєр" />}
    tabs={<MusicTabs label="Розділи музики" sections={sections} current="library" links={links()} more={{ label: 'Ще', icon: Menu, onOpen: vi.fn() }} />}
  >
    <p>Вміст</p>
  </MusicShell>
);

const pictures = (container: HTMLElement) => [...container.querySelectorAll<HTMLImageElement>('[data-slot="app-backdrop"] img')];

const shown = (container: HTMLElement) => pictures(container).filter((image) => image.classList.contains('opacity-100')).map((image) => image.getAttribute('src'));

describe('MusicShell', () => {
  it('has one main area with the name of the module, and each navigation under a name of its own', () => {
    render(shell());
    const main = within(screen.getByRole('main', { name: 'Головна область' }));
    expect(main.getByRole('heading', { level: 2, name: 'Музика' })).toBeTruthy();
    expect(main.getByText('Вміст')).toBeTruthy();
    expect(screen.getAllByRole('navigation', { name: 'Основна навігація' })).toHaveLength(1);
    const sidebar = within(screen.getAllByRole('navigation', { name: 'Розділи музики' })[0]!);
    expect(sidebar.getByRole('link', { name: 'Медіатека' }).getAttribute('aria-current')).toBe('page');
    expect(sidebar.getByRole('link', { name: 'Вечір' }).getAttribute('href')).toBe('/music/playlist-p');
  });
});

describe('AppBackdrop', () => {
  it('grey before the first cover; the next one replaces it only when it has loaded', () => {
    const { container, rerender } = render(<AppBackdrop coverUrl={null} />);
    const backdrop = container.querySelector<HTMLElement>('[data-slot="app-backdrop"]')!;
    expect(backdrop.dataset['live']).toBe('false');
    rerender(<AppBackdrop coverUrl="/a.webp" />);
    expect(shown(container)).toEqual([]);
    fireEvent.load(pictures(container)[0]!);
    expect(shown(container)).toEqual(['/a.webp']);
    rerender(<AppBackdrop coverUrl="/b.webp" />);
    expect(shown(container)).toEqual(['/a.webp']);
    fireEvent.load(pictures(container)[1]!);
    expect(shown(container)).toEqual(['/b.webp']);
    expect(backdrop.dataset['live']).toBe('true');
    rerender(<AppBackdrop coverUrl="/c.webp" />);
    expect(pictures(container)).toHaveLength(2);
  });
});

/** Relative luminance of a grey, and of the page's overlay on it (AppBackdrop: 28 % and 24 % of almost black). */
const luminance = (grey: number) => (grey <= 0.04045 ? grey / 12.92 : ((grey + 0.055) / 1.055) ** 2.4);
const contrast = (light: number, dark: number) => (luminance(light) + 0.05) / (luminance(dark) + 0.05);
const over = (alpha: number, top: number, bottom: number) => alpha * top + (1 - alpha) * bottom;
const underOverlay = (cover: number) => over(0.24, 0.045, over(0.28, 0.048, cover));

const sample = (grey: (x: number, y: number) => number) => Array.from({ length: 144 }, (_, index) => [...Array(3).fill(grey(index % 12, Math.floor(index / 12))), 255]).flat() as number[];

describe('text on a cover of any colour (WCAG 1.4.3)', () => {
  it('a dark cover is shown as it is, a bright one is darkened — also when only a part of it is bright', () => {
    expect(coverDimming(sample(() => 90))).toBe(1);
    expect(coverDimming(sample(() => 255))).toBeCloseTo(COVER_BRIGHTNESS_LIMIT, 2);
    expect(coverDimming(sample((x, y) => (x < 4 && y < 4 ? 255 : 0)))).toBeCloseTo(COVER_BRIGHTNESS_LIMIT, 2);
  });

  it('at the limit grey text keeps 4.5:1, also in the selected row; a line of a text that is not sung yet — 3:1', () => {
    const page = underOverlay(COVER_BRIGHTNESS_LIMIT);
    const grey = 0xc5 / 255;
    expect(contrast(grey, page)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(grey, over(0x0b / 255, 1, page))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(over(0.5, 1, page), page)).toBeGreaterThanOrEqual(3);
  });
});

describe('LyricsText', () => {
  it('marks the sung line and plays from a pressed one; lines without a time are text', async () => {
    const user = userEvent.setup();
    const onLine = vi.fn();
    const lines = [{ startMs: 0, text: 'Перший' }, { startMs: 4_000, text: '' }, { startMs: 9_000, text: 'Другий' }];
    const { rerender } = render(<LyricsText label="Текст" lines={lines} current={0} onLine={onLine} />);
    expect(screen.getAllByRole('button').map((line) => line.getAttribute('aria-current'))).toEqual(['true', null]);
    await user.click(screen.getByRole('button', { name: 'Другий' }));
    expect(onLine).toHaveBeenCalledWith(9_000);
    rerender(<LyricsText label="Текст" lines={[{ startMs: null, text: 'Перший' }]} current={-1} onLine={onLine} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('region', { name: 'Текст' }).tabIndex).toBe(0);
  });
});

const equalizerLabels: EqualizerLabels = {
  title: 'Еквалайзер',
  processing: 'Обробка звуку',
  preset: 'Профіль',
  customPreset: 'Власний',
  reset: 'Скинути',
  spectrum: 'Спектр',
  processingOff: 'Вимкнено',
  compensation: (db) => `Компенсація ${db}`,
  level: (db) => `${db} дБ`,
};

const setup = (preset: string | null = 'flat') => {
  const on = { onEnabled: vi.fn(), onBand: vi.fn(), onPreset: vi.fn(), onReset: vi.fn() };
  const bands = [60, 400, 15_000].map((hz, index) => ({ id: String(hz), caption: String(hz), label: `${hz} Гц`, value: index === 1 ? 3 : 0 }));
  render(<Equalizer labels={equalizerLabels} enabled bands={bands} step={0.5} presets={[{ id: 'flat', label: 'Рівний' }, { id: 'vocal', label: 'Вокал' }]} preset={preset} compensationDb={-3} playing={false} readSpectrum={() => false} {...on} />);
  return on;
};

describe('Equalizer', () => {
  it('every band is a slider: arrows by a step, Page Up / Down by 3 dB, Home and a double press — flat', () => {
    const { onBand } = setup();
    const band = screen.getByRole('slider', { name: '400 Гц' });
    expect(band.getAttribute('aria-valuetext')).toBe('3 дБ');
    expect([band.getAttribute('aria-valuemin'), band.getAttribute('aria-valuemax')]).toEqual(['-12', '12']);
    for (const key of ['ArrowUp', 'ArrowLeft', 'PageUp', 'PageDown', 'Home', 'a']) fireEvent.keyDown(band, { key });
    fireEvent.doubleClick(band);
    expect(onBand.mock.calls).toEqual([[1, 3.5], [1, 2.5], [1, 6], [1, 0], [1, 0], [1, 0]]);
  });

  it('a height of the graph is a level and back', () => {
    const height = 260;
    const plot = height - PLOT.top - PLOT.bottom;
    for (const db of [12, 0, -4.5, -12]) expect(heightToLevel(PLOT.top + plot * levelToShare(db), height)).toBeCloseTo(db);
  });

  it('switch, presets and reset', async () => {
    const user = userEvent.setup();
    const { onEnabled, onPreset, onReset } = setup(null);
    expect((screen.getByRole('combobox', { name: 'Профіль' }) as HTMLSelectElement).selectedOptions[0]!.textContent).toBe('Власний');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Профіль' }), 'Вокал');
    expect(onPreset).toHaveBeenCalledWith('vocal');
    await user.click(screen.getByRole('switch', { name: 'Обробка звуку' }));
    expect(onEnabled).toHaveBeenCalledWith(false);
    await user.click(screen.getByRole('button', { name: 'Скинути' }));
    expect(onReset).toHaveBeenCalledOnce();
    expect(screen.getByText('Компенсація -3')).toBeTruthy();
  });

  it('one effect at a time, and its strength', async () => {
    const user = userEvent.setup();
    const [onEffect, onAmount] = [vi.fn(), vi.fn()];
    render(<SoundEffects labels={{ title: 'Ефекти', amount: 'Сила' }} effects={[{ id: 'none', label: 'Без ефекту' }, { id: 'echo', label: 'Ехо' }]} effect="none" amount={65} onEffect={onEffect} onAmount={onAmount} />);
    const effects = within(screen.getByRole('region', { name: 'Ефекти' }));
    expect(effects.getByRole('button', { name: 'Без ефекту' }).getAttribute('aria-pressed')).toBe('true');
    await user.click(effects.getByRole('button', { name: 'Ехо' }));
    expect(onEffect).toHaveBeenCalledWith('echo');
    fireEvent.keyDown(effects.getByRole('slider', { name: 'Сила' }), { key: 'ArrowRight' });
    expect(onAmount).toHaveBeenCalledWith(66);
  });
});

describe('dialogs and notes', () => {
  it('a name is trimmed, an empty one is not sent; a second press waits for the first', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(() => new Promise<void>(() => undefined));
    const onClose = vi.fn();
    render(
      <MusicDialog title="Новий плейлист" closeLabel="Закрити" onClose={onClose}>
        <MusicNameForm label="Назва" submitLabel="Створити" maxLength={10} onSubmit={onSubmit} />
      </MusicDialog>,
    );
    const dialog = within(screen.getByRole('dialog', { name: 'Новий плейлист' }));
    await user.type(dialog.getByRole('textbox', { name: 'Назва' }), '   {Enter}');
    expect(onSubmit).not.toHaveBeenCalled();
    await user.type(dialog.getByRole('textbox', { name: 'Назва' }), 'Вечір {Enter}{Enter}');
    expect(onSubmit.mock.calls).toEqual([['Вечір']]);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('a note is a live region that is there before the note', () => {
    const { rerender } = render(<MusicToast>{null}</MusicToast>);
    const region = screen.getByRole('status');
    rerender(<MusicToast>За чергою</MusicToast>);
    expect(region.textContent).toBe('За чергою');
  });
});
