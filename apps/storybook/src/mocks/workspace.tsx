/*
 * Storybook-only mock data and compositions for the Workspace UI (Stage 3 PR B).
 * Ukrainian labels are a preview of the copy, not a localisation decision; the components
 * themselves receive every string through props.
 */
import { useState, type ReactNode } from 'react';
import {
  Avatar,
  AvatarFallback,
  Bell,
  Button,
  House,
  MessageCircle,
  Music,
  MusicMiniPlayer,
  NavigationSidebar,
  Search,
  Bookmark,
  FeedWidget,
  FriendsActivity,
  PostComposer,
  type ComposerAttachmentItem,
  type FeedPostItem,
  type FeedWidgetLabels,
  type FriendActivityItem,
  type FriendsActivityLabels,
  type PostComposerLabels,
  Settings,
  Users,
  WorkspaceDock,
  WorkspaceDockItem,
  WorkspaceFrame,
  WorkspaceHeader,
  WorkspaceStage,
  ChatPage,
  MusicPage,
  NowPlaying,
  type ChatConversationItem,
  type ChatMessageItem,
  type ChatPageLabels,
  type ChatWidgetLabels,
  type MusicPageLabels,
  type MusicTrackItem,
  type MusicWidgetLabels,
  type NavigationItem,
} from '@riftroom/ui';
import { fn } from 'storybook/test';

export const chatLabels: ChatWidgetLabels = {
  title: 'Чат',
  expand: 'Відкрити чат у головній області',
  collapse: 'Повернути чат на бічну панель',
  searchPlaceholder: 'Пошук розмов',
  conversations: 'Розмови',
  noConversations: 'Розмов ще немає. Напишіть другові — розмова з’явиться тут.',
  selectConversation: 'Оберіть розмову ліворуч',
  noMessages: 'Повідомлень ще немає. Почніть розмову першим.',
  messages: 'Повідомлення',
  composer: 'Повідомлення',
  composerPlaceholder: 'Напишіть повідомлення…',
  send: 'Надіслати',
  unread: (count) => `${count} непрочитан${count === 1 ? 'е' : 'их'}`,
};

export const musicLabels: MusicWidgetLabels = {
  title: 'Музика',
  expand: 'Відкрити музику в головній області',
  collapse: 'Повернути музику на бічну панель',
  nowPlaying: 'Зараз грає',
  nothingPlaying: 'Нічого не грає',
  nothingPlayingHint: 'Оберіть трек у бібліотеці або приєднайтеся до кімнати.',
  play: 'Відтворити',
  pause: 'Пауза',
  previous: 'Попередній трек',
  next: 'Наступний трек',
  like: 'Додати до вподобаного',
  shuffle: 'Перемішати',
  repeat: 'Повтор',
  position: 'Позиція відтворення',
  positionValue: (position, duration) => `${position} з ${duration}`,
  upNext: 'Далі в черзі',
};

/** The Chat page (D-15, redesign 3/3) adds states, "back" and honest sending to the widget copy. */
export const chatPageLabels: ChatPageLabels = {
  ...chatLabels,
  collapse: 'Закрити чат',
  selectConversation: 'Оберіть розмову, щоб побачити повідомлення.',
  back: 'До розмов',
  loadingConversations: 'Завантаження розмов…',
  conversationsError: 'Не вдалося завантажити розмови.',
  loadingMessages: 'Завантаження повідомлень…',
  messagesError: 'Не вдалося завантажити повідомлення.',
  retry: 'Спробувати ще раз',
  conversationNotFound: 'Такої розмови немає. Оберіть іншу зі списку.',
  sendUnavailable: 'незабаром',
  sendUnavailableNote: 'Демо: надсилання з’явиться разом із сервером чату. Чернетка зберігається.',
};

export const musicPageLabels: MusicPageLabels = {
  ...musicLabels,
  unavailable: 'незабаром',
  page: 'Сторінка музики',
  queueEmpty: 'Черга порожня.',
  library: 'Бібліотека',
  liked: 'Вподобане',
  likedEmpty: 'Позначте трек сердечком — він з’явиться тут.',
  libraryNote: 'Плейлисти, альбоми й пошук музики — незабаром.',
};

export const conversations: ChatConversationItem[] = [
  { id: 'c1', title: 'Олексій Коваль', initials: 'ОК', preview: 'Слухаєш цей альбом? Друга сторона просто космос', timeLabel: '14:27', unreadCount: 2 },
  { id: 'c2', title: 'Марія Шевчук', initials: 'МШ', preview: 'Можемо ввечері зібратися в кімнаті', timeLabel: '12:03' },
  { id: 'c3', title: 'Данило Кравець', initials: 'ДК', preview: 'Класний трек, дякую!', timeLabel: 'Вчора' },
  { id: 'c4', title: 'Нічні сесії', initials: 'НС', preview: 'Ірина: додала три треки в чергу', timeLabel: 'Вчора', unreadCount: 5 },
  { id: 'c5', title: 'Євген Гончар', initials: 'ЄГ', preview: 'Скинь, будь ласка, той ремікс', timeLabel: 'Пн' },
  { id: 'c6', title: 'Ганна Литвин', initials: 'ГЛ', preview: 'Ґрунтовна добірка, зберегла собі', timeLabel: 'Нд' },
];

export const messages: ChatMessageItem[] = [
  { id: 'm1', author: 'Олексій Коваль', initials: 'ОК', text: 'Привіт! Слухаєш цей альбом?', timeLabel: '14:21' },
  { id: 'm2', author: 'Ви', initials: 'ТК', text: 'Так, другий раз поспіль. Midnight Echo — найкращий трек.', timeLabel: '14:23', own: true },
  { id: 'm3', author: 'Олексій Коваль', initials: 'ОК', text: 'Друга сторона просто космос. Зберемося ввечері в кімнаті?', timeLabel: '14:26' },
  { id: 'm4', author: 'Ви', initials: 'ТК', text: 'Давай о 21:00. Я покличу Марію.', timeLabel: '14:27', own: true },
];

export const tracks: MusicTrackItem[] = [
  { id: 't1', title: 'Midnight Echo', artist: 'Ambient Session', durationLabel: '6:21' },
  { id: 't2', title: 'Northern Lights', artist: 'Glasshouse', durationLabel: '4:05' },
  { id: 't3', title: 'Тиша над Дніпром', artist: 'Kyiv Nocturne', durationLabel: '5:12' },
  { id: 't4', title: 'Low Tide', artist: 'Mareva', durationLabel: '3:48' },
  { id: 't5', title: 'Ґрафітові хмари', artist: 'Півн. Вітер', durationLabel: '4:33' },
];

export const navItems: NavigationItem[] = [
  { id: 'home', label: 'Головна', icon: House },
  { id: 'search', label: 'Пошук', note: 'незабаром', icon: Search, disabled: true },
  { id: 'music', label: 'Музика', icon: Music },
  { id: 'chat', label: 'Чат', icon: MessageCircle, indicator: true, indicatorLabel: 'є непрочитані повідомлення' },
  // Storybook preview only: these sections do not exist yet, so they are rendered disabled.
  { id: 'friends', label: 'Друзі', note: 'незабаром', icon: Users, disabled: true },
  { id: 'saved', label: 'Збережене', note: 'незабаром', icon: Bookmark, disabled: true },
];

export const settingsItem: NavigationItem = { id: 'settings', label: 'Налаштування', icon: Settings };
export const notificationsItem: NavigationItem = {
  id: 'notifications',
  label: 'Сповіщення',
  icon: Bell,
  indicator: true,
  indicatorLabel: 'є нові',
};
export const profile = { name: 'Тарас Коваленко', initials: 'ТК', label: 'Профіль: Тарас Коваленко', onSelect: fn() };

/** Wordmark (D-15: no Rift mark in the app shell). */
export function Wordmark() {
  return <span className="text-lead font-semibold tracking-[0.18em]">RIFTROOM</span>;
}

/** Kept for the Header / Navigation stories: a compact monogram. */
export function BrandMark() {
  return <span className="text-lead font-semibold">R</span>;
}

export const feedLabels: FeedWidgetLabels = {
  title: 'Головна',
  subtitle: 'Музика, друзі й усе, що відбувається навколо.',
  posts: 'Стрічка',
  loading: 'Завантаження стрічки…',
  error: 'Не вдалося завантажити стрічку.',
  retry: 'Спробувати ще раз',
  empty: 'Тут поки порожньо.',
  track: 'Трек',
  recommendation: 'Рекомендація',
  like: (count) => `Подобається: ${count}`,
  comments: (count) => `Коментарі: ${count}`,
  share: 'Поділитися',
  unavailable: 'незабаром',
  local: 'лише на цьому пристрої',
  listen: (title) => `Слухати «${title}»`,
  listeningSession: 'Кімната прослуховування',
  host: (name) => `Веде ${name}`,
  openRoom: 'Переглянути кімнату',
  menu: { open: (author) => `Дії з постом: ${author}`, hide: 'Сховати пост', delete: 'Видалити пост', copyLink: 'Копіювати посилання', report: 'Поскаржитися' },
  hiddenNotice: 'Пост приховано',
  undoHide: 'Повернути',
  announcements: { hidden: 'Пост приховано', restored: 'Пост повернуто', deleted: 'Пост видалено' },
};

export const composerLabels: PostComposerLabels = {
  region: 'Нова публікація',
  placeholder: 'Що у вас нового?',
  attachTrack: 'Додати поточний трек',
  attachTrackUnavailable: 'Немає поточного треку',
  attachImage: 'Додати демо-зображення',
  removeAttachment: 'Прибрати вкладення',
  publish: 'Опублікувати',
  cancel: 'Скасувати',
  scope: 'Публікується лише на цьому пристрої, до перезавантаження',
  errors: { 'empty-post': 'Напишіть щось або додайте вкладення.', 'too-long': 'Задовгий текст.' },
  remaining: (count) => `Залишилось символів: ${count}`,
  published: 'Пост додано на цьому пристрої',
};

export const friendsLabels: FriendsActivityLabels = {
  title: 'Друзі зараз',
  note: 'Демо-статуси, не в реальному часі',
  presence: { online: 'у мережі', away: 'на паузі', offline: 'не в мережі' },
  inRoom: 'У кімнаті прослуховування',
  loading: 'Завантаження…',
  error: 'Не вдалося завантажити активність друзів.',
  empty: 'Поки нікого.',
};

export const friends: FriendActivityItem[] = [
  { id: 'f2', name: 'Ірина Бондар', initials: 'ІБ', presence: 'online', statusLabel: 'У кімнаті «Нічна кімната» · 6 учасників', inRoom: true, listening: false },
  { id: 'f1', name: 'Марія Шевчук', initials: 'МШ', presence: 'online', statusLabel: 'Слухає Midnight Echo · Ambient Session', inRoom: false, listening: true },
  { id: 'f3', name: 'Данило', initials: 'Д', presence: 'away', statusLabel: 'Слухає Low Tide · Mareva', inRoom: false, listening: true },
  { id: 'f4', name: 'Олексій Коваль', initials: 'ОК', presence: 'offline', statusLabel: 'Не в мережі', inRoom: false, listening: false },
];

export const feedPosts: FeedPostItem[] = [
  { id: 'p1', authorName: 'Марія Шевчук', authorHandle: '@maria.sh', initials: 'МШ', publishedAt: '2026-12-02T11:20:00Z', publishedLabel: '40 хвилин тому', text: 'Сьогодні в кімнаті о дев’ятій — збираємо нічний плейлист.', likeCount: 12, commentCount: 3, liked: false },
  {
    id: 'p2',
    authorName: 'Олексій Коваль',
    authorHandle: '@oleksii',
    initials: 'ОК',
    publishedAt: '2026-12-02T10:00:00Z',
    publishedLabel: '2 години тому',
    text: 'Друга сторона цього альбому — просто космос.',
    attachment: { kind: 'track', title: 'Midnight Echo', artist: 'Ambient Session', durationLabel: '6:21' },
    likeCount: 24,
    commentCount: 6,
    liked: true,
  },
  {
    id: 'p3',
    authorName: 'Нічні сесії',
    authorHandle: '@night.sessions',
    initials: 'НС',
    publishedAt: '2026-12-02T07:00:00Z',
    publishedLabel: '5 годин тому',
    text: 'Тиша, вініл і дощ за вікном.',
    attachment: { kind: 'image', alt: 'Монохромна абстрактна ілюстрація', seed: 7 },
    likeCount: 87,
    commentCount: 14,
    liked: false,
  },
  {
    id: 'p6',
    authorName: 'Ірина Бондар',
    authorHandle: '@iryna',
    initials: 'ІБ',
    publishedAt: '2026-12-02T06:30:00Z',
    publishedLabel: '5 годин тому',
    text: 'Відкрила кімнату — заходьте послухати разом.',
    attachment: { kind: 'listening-session', roomName: 'Нічна кімната', hostName: 'Ірина', participantsLabel: '6 учасників', track: { title: 'Northern Lights', artist: 'Glasshouse' } },
    likeCount: 9,
    commentCount: 1,
    liked: false,
  },
  {
    id: 'p4',
    authorName: 'RIFTROOM',
    authorHandle: '@riftroom',
    initials: 'R',
    publishedAt: '2026-12-01T10:00:00Z',
    publishedLabel: 'вчора',
    text: 'Для повільного вечора.',
    attachment: { kind: 'recommendation', title: 'Low Tide', artist: 'Mareva', note: 'Схоже на те, що ви слухаєте останнім часом.' },
    likeCount: 41,
    commentCount: 2,
    liked: false,
  },
];

const NOW_PLAYING: ComposerAttachmentItem = { kind: 'track', title: 'Midnight Echo', artist: 'Ambient Session', durationLabel: '6:21' };

/**
 * Home with story-local state: likes, hiding, the composer (the app keeps all of it in the Social
 * module and validates there — here only "empty" is checked, to show the error state).
 */
export function FeedDemo({ withFriendsStrip = true }: { withFriendsStrip?: boolean }) {
  const [posts, setPosts] = useState(feedPosts);
  const [text, setText] = useState('');
  const [attachment, setAttachment] = useState<ComposerAttachmentItem | null>(null);
  const [error, setError] = useState<'empty-post' | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [sequence, setSequence] = useState(1);
  const update = (id: string, change: (post: FeedPostItem) => FeedPostItem) => setPosts((all) => all.map((post) => (post.id === id ? change(post) : post)));
  return (
    <FeedWidget
      labels={feedLabels}
      posts={posts}
      onToggleLike={(id) => update(id, (post) => ({ ...post, liked: !post.liked, likeCount: post.likeCount + (post.liked ? -1 : 1) }))}
      onHide={(id) => update(id, (post) => ({ ...post, hidden: true }))}
      onUndoHide={(id) => update(id, (post) => ({ ...post, hidden: false }))}
      onDelete={(id) => setPosts((all) => all.filter((post) => post.id !== id))}
      composer={
        <PostComposer
          labels={composerLabels}
          viewerInitials="Г"
          value={text}
          onChange={(value) => {
            setText(value);
            setError(null);
            setAnnouncement('');
          }}
          attachment={attachment}
          canAttachTrack
          onAttachTrack={() => setAttachment(NOW_PLAYING)}
          onAttachImage={() => setAttachment({ kind: 'image', alt: 'Демо-зображення: монохромна абстрактна ілюстрація', seed: 11 })}
          onRemoveAttachment={() => setAttachment(null)}
          onPublish={() => {
            if (text.trim() === '' && !attachment) {
              setError('empty-post');
              return false;
            }
            const post: FeedPostItem = {
              id: `local-${sequence}`,
              authorName: 'Гість',
              authorHandle: '@guest',
              initials: 'Г',
              publishedAt: '2026-12-02T12:00:00Z',
              publishedLabel: 'щойно',
              ...(text.trim() ? { text: text.trim() } : {}),
              ...(attachment ? { attachment } : {}),
              likeCount: 0,
              commentCount: 0,
              liked: false,
              local: true,
            };
            setPosts((all) => [post, ...all]);
            setSequence((n) => n + 1);
            setText('');
            setAttachment(null);
            setAnnouncement(composerLabels.published);
            return true;
          }}
          onCancel={() => {
            setText('');
            setAttachment(null);
            setError(null);
          }}
          error={error}
          maxLength={2000}
          announcement={announcement}
        />
      }
      aside={
        withFriendsStrip ? (
          <div className="@5xl/workspace:hidden">
            <FriendsActivity labels={friendsLabels} friends={friends} variant="strip" headingLevel={3} />
          </div>
        ) : undefined
      }
    />
  );
}

/** The Chat page with story-local selection and drafts (the app keeps them in the Chat module). */
export function ChatPageDemo({ initial = 'c1', onClose }: { initial?: string | undefined; onClose?: () => void }) {
  const [active, setActive] = useState<string | undefined>(initial);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const key = active ?? '';
  return (
    <ChatPage
      labels={chatPageLabels}
      conversations={conversations}
      activeConversationId={active}
      activeConversationSubtitle={active === 'c1' ? 'Слухає Midnight Echo' : undefined}
      messages={active === 'c1' ? messages : []}
      onSelectConversation={setActive}
      onBack={() => setActive(undefined)}
      onClose={onClose ?? fn()}
      draft={drafts[key] ?? ''}
      onDraftChange={(text) => setDrafts((all) => ({ ...all, [key]: text }))}
    />
  );
}

/** The Music page and Now Playing with story-local play / like (the app: the one playback session). */
export function useMusicDemo() {
  const [isPlaying, setPlaying] = useState(true);
  const [liked, setLiked] = useState(false);
  return {
    labels: musicPageLabels,
    track: tracks[0] ?? null,
    isPlaying,
    progress: 44,
    positionLabel: '2:48',
    durationLabel: '6:21',
    liked,
    onPlayPause: () => setPlaying((value) => !value),
    onToggleLike: () => setLiked((value) => !value),
  };
}

export type Surface = 'empty' | 'chat' | 'music';
export type HeaderVariant = 'A' | 'B';

const musicState = {
  track: tracks[0] ?? null,
  isPlaying: true,
  progress: 44,
  positionLabel: '2:48',
  durationLabel: '6:21',
  queue: tracks.slice(1),
  liked: false,
};

export interface WorkspaceDemoProps {
  surface: Surface;
  /** D-7: A (approved) or B (rejected variant, kept for comparison). */
  header: HeaderVariant;
  /** Fixed-size preview (container queries make the frame adapt to it). */
  size?: { width: number; height: number };
  /** Story-local state so expand / collapse can be tried; real moves are Stage 4. */
  interactive?: boolean;
}

function HeaderActions({ compact }: { compact?: boolean }) {
  return (
    <>
      <Button variant="ghost" size="icon-lg" aria-label="Пошук" className="text-muted-foreground">
        <Search strokeWidth={1.5} />
      </Button>
      <Button variant="ghost" size="icon-lg" aria-label="Сповіщення, є нові" className="relative text-muted-foreground">
        <Bell strokeWidth={1.5} />
        <span aria-hidden="true" className="absolute top-2.5 right-2.5 size-1.5 rounded-full bg-signal" />
      </Button>
      {!compact && (
        <button type="button" className="ml-1 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
          <span className="sr-only">{profile.label}</span>
          <Avatar aria-hidden="true" className="size-9">
            <AvatarFallback className="bg-surface-3 text-caption">{profile.initials}</AvatarFallback>
          </Avatar>
        </button>
      )}
    </>
  );
}

export function WorkspaceDemo({ surface: initialSurface, header, size, interactive = false }: WorkspaceDemoProps) {
  const [surface, setSurface] = useState<Surface>(initialSurface);
  const go = (next: Surface) => (interactive ? () => setSurface(next) : fn());
  const activeNav = surface === 'empty' ? 'home' : surface;

  const musicDemo = useMusicDemo();
  const chat = () => <ChatPageDemo onClose={go('empty')} />;
  const music = (placement: 'dock-shared' | 'stage') =>
    placement === 'stage' ? (
      <MusicPage {...musicDemo} queue={musicState.queue} likedTracks={musicDemo.liked && musicDemo.track ? [musicDemo.track] : []} onCollapse={go('empty')} />
    ) : (
      <NowPlaying {...musicDemo} onOpen={go('music')} />
    );

  // The context panel (D-15): Now Playing while Music is not the open page, and Friends Activity
  // under it; the Chat is a section of its own.
  const dockItems: ReactNode[] = [];
  if (surface !== 'music')
    dockItems.push(
      <WorkspaceDockItem key="music" size="natural">
        {music('dock-shared')}
      </WorkspaceDockItem>,
    );
  dockItems.push(
    <WorkspaceDockItem key="friends" size="natural">
      <FriendsActivity labels={friendsLabels} friends={friends} />
    </WorkspaceDockItem>,
  );

  const frame = (
    <WorkspaceFrame
      className={size ? 'h-full' : undefined}
      header={header === 'A' ? <WorkspaceHeader brand={<Wordmark />} actions={<HeaderActions />} /> : undefined}
      navigation={
        <NavigationSidebar
          label="Основна навігація"
          items={navItems}
          footerItems={header === 'B' ? [notificationsItem, settingsItem] : []}
          activeId={activeNav}
          onNavigate={(id) => interactive && (id === 'home' || id === 'chat' || id === 'music') && setSurface(id === 'home' ? 'empty' : id)}
          brand={<Wordmark />}
          profile={profile}
        />
      }
      dock={<WorkspaceDock label="Віджети">{dockItems}</WorkspaceDock>}
      stage={
        <WorkspaceStage label="Головна область" home={<FeedDemo />}>
          {surface === 'chat' ? chat() : surface === 'music' ? music('stage') : undefined}
        </WorkspaceStage>
      }
      miniPlayer={
        surface === 'music' ? undefined : (
          <MusicMiniPlayer label="Міні-плеєр" labels={musicLabels} track={musicDemo.track} isPlaying={musicDemo.isPlaying} progress={44} onPlayPause={musicDemo.onPlayPause} onOpen={go('music')} />
        )
      }
    />
  );

  if (!size) return frame;
  return (
    // ring instead of border: a border would shrink the frame below the container breakpoints.
    <div className="overflow-hidden rounded-xl ring-1 ring-border" style={{ width: size.width, height: size.height }}>
      {frame}
    </div>
  );
}
