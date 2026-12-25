/*
 * Storybook-only: the Music page (DESIGN D-17) on the real components with story-local state — no sound, no requests.
 * The app composes the same components in apps/web/src/modules/music/presentation.
 */
import { useState, type ReactNode } from 'react';
import {
  AppBackdrop,
  Equalizer,
  Heart,
  History,
  House,
  LibraryBig,
  ListMusic,
  LyricsText,
  Menu,
  MicVocal,
  MusicHero,
  MusicIconButton,
  MusicPill,
  musicPill,
  MusicSearch,
  MusicShell,
  MusicSidebar,
  MusicTabs,
  MusicViewHeader,
  MusicViewLink,
  Minimize2,
  NavigationStrip,
  NowPlayingView,
  PlayerBar,
  PlayerScrubber,
  QueueList,
  SlidersHorizontal,
  SoundEffects,
  TrackGrid,
  TrackList,
  TrackListStatus,
  type EqualizerLabels,
  type MusicLinks,
  type MusicSection,
  type MusicTrackItem,
  type PlayerLabels,
  type TrackListLabels,
} from '@riftroom/ui';
import { navItems, tracks as plainTracks } from './shared';

/** A picture without a file: two colours of the same light. */
const cover = ([from, to]: readonly [string, string]) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="205" cy="105" r="62" fill="${to}" opacity=".7"/></svg>`)}`;

const COLOURS = [
  ['#1b2a5c', '#c98f7a'],
  ['#0f4b4f', '#d5dfa6'],
  ['#3a1238', '#e58a5c'],
  ['#22304a', '#8fb4cf'],
  ['#2a2a30', '#9b8fc4'],
] as const;
export const musicTracks: MusicTrackItem[] = plainTracks.map((track, index) => ({ ...track, coverUrl: cover(COLOURS[index % COLOURS.length]!), genre: index % 2 === 0 ? 'Ембієнт' : 'Електроніка' }));

export const playerLabels: PlayerLabels = {
  player: 'Плеєр',
  nothingPlaying: 'Нічого не грає',
  play: 'Відтворити',
  pause: 'Пауза',
  previous: 'Попередній трек',
  next: 'Наступний трек',
  like: 'Додати до улюблених',
  shuffle: 'Випадковий порядок',
  repeat: 'Повтор треку',
  position: 'Позиція відтворення',
  positionValue: (position, duration) => `${position} з ${duration}`,
  volume: 'Гучність',
  mute: 'Вимкнути звук',
  unmute: 'Увімкнути звук',
  lyrics: 'Текст треку',
  queue: 'Черга',
  sound: 'Звучання',
  expand: 'Зараз грає',
};

const listLabels: TrackListLabels = {
  play: 'Відтворити',
  pause: 'Пауза',
  likeTrack: (title) => `Додати до улюблених: ${title}`,
  trackActions: (title) => `Дії з треком: ${title}`,
  moveUp: (title) => `Вище в черзі: ${title}`,
  moveDown: (title) => `Нижче в черзі: ${title}`,
  removeFromQueue: (title) => `Прибрати з черги: ${title}`,
};

const equalizerLabels: EqualizerLabels = {
  title: 'Еквалайзер',
  processing: 'Обробка звуку',
  preset: 'Профіль',
  customPreset: 'Власний',
  reset: 'Скинути еквалайзер',
  spectrum: 'Спектр частот',
  processingOff: 'Обробку вимкнено',
  compensation: (db) => `Автопідсилення ${db} дБ`,
  level: (db) => `${db > 0 ? '+' : ''}${db} дБ`,
};

const HOME: MusicSection = { view: 'home', label: 'Головна', icon: House };
const LIBRARY: MusicSection = { view: 'library', label: 'Медіатека', icon: LibraryBig };
const QUEUE: MusicSection = { view: 'queue', label: 'Черга', icon: ListMusic };
const SOUND: MusicSection = { view: 'sound', label: 'Звучання', icon: SlidersHorizontal };
const SECTIONS: MusicSection[] = [HOME, LIBRARY, { view: 'liked', label: 'Улюблені', icon: Heart }, { view: 'recent', label: 'Нещодавні', icon: History }];

const LINES = ['Місто гасить вікна одне за одним', 'Луна від кроків ще пам’ятає день', 'Опівночі все звучить повільніше', 'Навіть годинник тримає подих'].map((text, index) => ({ startMs: index * 20_000, text }));
const HZ = [60, 150, 400, 1_000, 2_400, 15_000];
const nothing = () => {};
const FLAT = HZ.map(() => 0);
const PRESETS = [
  { id: 'flat', label: 'Рівний' },
  { id: 'vocal', label: 'Вокал' },
];
const EFFECTS = ['Без ефекту', 'Underwater', 'Lo-Fi', 'Телефон', 'Ехо', 'Реверберація'].map((label) => ({ id: label, label }));

/** A still picture of a spectrum: louder at the left, as music is. */
const readSpectrum = (levels: Float32Array) => {
  for (let index = 0; index < levels.length; index += 1) levels[index] = (1 - index / levels.length) * (0.55 + 0.35 * Math.sin(index * 1.7));
  return true;
};

function SoundDemo({ playing }: { playing: boolean }) {
  const [enabled, setEnabled] = useState(true);
  const [bands, setBands] = useState<number[]>([4, 2, 0, -2, 1, 3]);
  const [effect, setEffect] = useState(EFFECTS[0]!.id);
  const [amount, setAmount] = useState(65);
  const flat = bands.every((value) => value === 0);
  return (
    <>
      <MusicViewHeader title="Звучання" />
      <Equalizer
        labels={equalizerLabels}
        enabled={enabled}
        bands={HZ.map((hz, index) => ({ id: String(hz), caption: hz >= 1_000 ? `${hz / 1_000}k` : String(hz), label: `${hz} Гц`, value: bands[index]! }))}
        step={0.5}
        presets={PRESETS}
        preset={flat ? 'flat' : null}
        compensationDb={0 - Math.max(0, ...bands)}
        playing={playing}
        readSpectrum={readSpectrum}
        onEnabled={setEnabled}
        onBand={(band, value) => setBands((all) => all.with(band, Math.max(-12, Math.min(12, value))))}
        onPreset={(id) => setBands(id === 'vocal' ? [-2, -1, 2, 4, 3, 0] : FLAT)}
        onReset={() => setBands(FLAT)}
      />
      <SoundEffects labels={{ title: 'Ефекти', amount: 'Сила ефекту' }} effects={EFFECTS} effect={effect} amount={amount} onEffect={setEffect} onAmount={setAmount} />
    </>
  );
}

export interface MusicPageDemoProps {
  /** The view to begin with: home, library, queue, sound, now, lyrics… */
  view?: string;
  /** Why there is no sound. */
  notice?: string;
  onCollapse?: () => void;
  onNavigate?: (id: string) => void;
}

export function MusicPageDemo({ view: initial = 'home', notice, onCollapse, onNavigate }: MusicPageDemoProps) {
  const [view, setView] = useState(initial);
  const [current, setCurrent] = useState('t1');
  const [isPlaying, setPlaying] = useState(notice === undefined);
  const [liked, setLiked] = useState<readonly string[]>(['t2']);
  const [queue, setQueue] = useState<readonly string[]>(musicTracks.map(({ id }) => id));
  const [progress, setProgress] = useState(44);
  const [volume, setVolume] = useState(70);
  const [query, setQuery] = useState('');
  const [line, setLine] = useState(1);
  const links: MusicLinks = { hrefOf: (to) => `#${to}`, open: setView };

  const rows = musicTracks.map((track) => ({ ...track, liked: liked.includes(track.id) }));
  const track = rows.find(({ id }) => id === current)!;
  const now = { id: current, isPlaying };
  const like = (id: string) => setLiked((all) => (all.includes(id) ? all.filter((other) => other !== id) : [...all, id]));
  const play = (id: string) => {
    setPlaying(id !== current || !isPlaying);
    setCurrent(id);
  };
  const step = (by: number) => setCurrent(queue[(queue.indexOf(current) + by + queue.length) % queue.length]!);

  const list = (title: string, shown: typeof rows) => (
    <>
      <MusicViewHeader title={title} />
      {shown.length === 0 ? (
        <TrackListStatus>
          <p>Нічого не знайдено.</p>
        </TrackListStatus>
      ) : (
        <TrackList label="Треки" tracks={shown} current={now} labels={listLabels} onPlay={play} onLike={like} onMore={nothing} />
      )}
    </>
  );
  const whole = (text?: ReactNode) => (
    <>
      <MusicViewHeader title={text ? 'Текст треку' : 'Зараз грає'} />
      <NowPlayingView track={track} text={text} note={text ? 'Синхронний текст' : undefined}>
        <MusicViewLink view={text ? 'now' : 'lyrics'} links={links} className={musicPill()}>
          <MicVocal aria-hidden="true" strokeWidth={1.8} />
          {text ? 'Обкладинка' : 'Текст'}
        </MusicViewLink>
      </NowPlayingView>
    </>
  );
  const home = (
    <>
      <MusicHero eyebrow="Вибір RiftRoom" track={rows[2]!} isPlaying={isPlaying && current === 't3'} labels={{ ...listLabels, listen: 'Слухати' }} onPlay={() => play('t3')} onLike={() => like('t3')} onMore={nothing} />
      <MusicViewHeader id="demo-for-you" title="Для тебе" />
      <TrackGrid labelledBy="demo-for-you" tracks={rows} current={now} labels={listLabels} onPlay={play} />
    </>
  );
  const upcoming = (
    <>
      <MusicViewHeader title="Черга" actions={<MusicPill onClick={() => setQueue((all) => all.slice(0, all.indexOf(current) + 1))}>Очистити далі</MusicPill>} />
      <QueueList
        label="Черга"
        tracks={queue.map((id) => rows.find((row) => row.id === id)!)}
        current={now}
        labels={listLabels}
        onPlay={play}
        onLike={like}
        onMove={(id, by) => setQueue((all) => all.toSpliced(all.indexOf(id), 1).toSpliced(all.indexOf(id) + by, 0, id))}
        onRemove={(id) => setQueue((all) => all.filter((other) => other !== id))}
      />
    </>
  );
  const content = () => {
    if (view === 'library') return list('Медіатека', rows);
    if (view === 'recent') return list('Нещодавні', rows.slice(0, 3));
    if (view === 'liked') return list('Улюблені', rows.filter((row) => row.liked));
    if (view === 'search') return list('Результати пошуку', rows.filter(({ title }) => title.toLowerCase().includes(query.toLowerCase())));
    if (view === 'queue') return upcoming;
    if (view === 'sound') return <SoundDemo playing={isPlaying} />;
    if (view === 'now') return whole();
    if (view === 'lyrics') return whole(<LyricsText label="Текст треку" lines={LINES} current={line} onLine={(startMs) => setLine(startMs / 20_000)} />);
    return home;
  };

  return (
    <>
      <AppBackdrop coverUrl={track.coverUrl ?? null} />
      <MusicShell
        label="Головна область"
        title="Музика"
        immersive={view === 'now' || view === 'lyrics'}
        sidebar={
          <MusicSidebar
            label="Розділи музики"
            brand="RiftRoom"
            homeView="home"
            sections={SECTIONS}
            footerSections={[QUEUE, SOUND]}
            current={view}
            links={links}
            playlistsLabel="Плейлисти"
            playlists={[{ id: 'p1', title: 'Пізній вечір', view: 'library', ...(rows[1]!.coverUrl && { coverUrl: rows[1]!.coverUrl }) }]}
            createLabel="Створити плейлист"
            onCreate={nothing}
          />
        }
        search={
          <MusicSearch
            label="Пошук треків"
            placeholder="Пошук треків і виконавців"
            value={query}
            onChange={(value) => {
              setQuery(value);
              setView(value === '' ? 'home' : 'search');
            }}
          />
        }
        appNavigation={
          <NavigationStrip
            label="Основна навігація"
            items={navItems.filter(({ id }) => id === 'home' || id === 'music' || id === 'chat')}
            activeId="music"
            renderLink={({ item, children, ...link }) => (
              <a
                key={item.id}
                {...link}
                href={`#${item.id}`}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate?.(item.id);
                }}
              >
                {children}
              </a>
            )}
          />
        }
        account={
          onCollapse && (
            <MusicIconButton label="Згорнути музику" onClick={onCollapse}>
              <Minimize2 aria-hidden="true" strokeWidth={1.8} />
            </MusicIconButton>
          )
        }
        player={
          <PlayerBar
            labels={playerLabels}
            track={track}
            isPlaying={isPlaying}
            liked={track.liked}
            shuffled={false}
            repeat={false}
            volume={volume}
            hasNext
            scrubber={<PlayerScrubber labels={playerLabels} progress={progress} positionLabel="2:48" durationLabel="6:21" onSeek={setProgress} />}
            notice={notice}
            openPanel={view === 'lyrics' || view === 'queue' || view === 'sound' || view === 'now' ? view : null}
            onTogglePlay={() => setPlaying((value) => !value)}
            onPrevious={() => step(-1)}
            onNext={() => step(1)}
            onToggleLike={() => like(current)}
            onToggleShuffle={nothing}
            onToggleRepeat={nothing}
            onVolume={setVolume}
            onToggleMute={() => setVolume((value) => (value === 0 ? 70 : 0))}
            onPanel={(panel) => setView(panel === view ? 'home' : panel)}
          />
        }
        tabs={<MusicTabs label="Розділи музики" sections={[HOME, LIBRARY, QUEUE, SOUND]} current={view} links={links} more={{ label: 'Ще', icon: Menu, onOpen: nothing }} />}
      >
        {content()}
      </MusicShell>
    </>
  );
}
