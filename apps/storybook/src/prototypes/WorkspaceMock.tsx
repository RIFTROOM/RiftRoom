/*
 * PROTOTYPE for design decisions D-2 (background) and D-3 (typography) — Storybook only.
 * It reproduces the approved reference composition with real @riftroom/ui primitives so the
 * owner can judge colours and type in context. It is NOT the WorkspaceFrame / NavigationSidebar /
 * ChatWidget / MusicWidget of PR B, and the light in the Stage is a placeholder, not the Rift (PR C).
 */
import type { CSSProperties, ReactNode } from 'react';
import {
  Avatar,
  AvatarFallback,
  Badge,
  Bell,
  Button,
  Ellipsis,
  Heart,
  House,
  MessageCircle,
  Music,
  Pause,
  Plus,
  Repeat,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  Slider,
  Users,
  cn,
} from '@riftroom/ui';

export type ThemeOverrides = Partial<Record<`--${string}`, string>>;

const conversations = [
  { name: 'Олексій', initials: 'ОК', preview: 'Слухаєш цей альбом?', time: '14:27', unread: 2 },
  { name: 'Марія', initials: 'МШ', preview: 'Можемо ввечері зібратися…', time: '12:03', unread: 0 },
  { name: 'Данило', initials: 'ДК', preview: 'Класний трек, дякую', time: 'Вчора', unread: 0 },
];

/** Placeholder brand mark (the real `Rift mark` is part of PR C). */
function MarkPlaceholder({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn('size-6 text-rift-glow', className)}>
      <path
        fill="currentColor"
        d="M12.6 1.5c.3 3.6 1.2 6 3.1 7.6 1.5 1.3 3.6 1.9 6.8 2.3-3.3.6-5.4 1.4-6.8 2.9-1.6 1.7-2.4 4.4-2.9 8.2-.4-3.5-1.3-5.9-3-7.5-1.4-1.3-3.6-2-6.8-2.6 3.1-.5 5.2-1.2 6.6-2.7 1.6-1.7 2.4-4.4 3-8.2Z"
      />
    </svg>
  );
}

function RailButton({ label, active = false, children }: { label: string; active?: boolean; children: ReactNode }) {
  return (
    <Button
      variant="ghost"
      size="icon-lg"
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'size-12 rounded-xl text-muted-foreground hover:text-foreground [&_svg:not([class*=size-])]:size-5',
        active && 'bg-surface-3 text-foreground',
      )}
    >
      {children}
    </Button>
  );
}

function ChatPreview() {
  return (
    <section aria-labelledby="mock-chat" className="flex flex-col gap-5 rounded-xl border bg-surface-1 p-6">
      <header className="flex items-center justify-between">
        <h2 id="mock-chat" className="text-title font-normal">
          Чат
        </h2>
        <Button variant="ghost" size="icon" aria-label="Нова розмова" className="text-muted-foreground">
          <Plus strokeWidth={1.5} />
        </Button>
      </header>
      <label className="flex h-11 items-center gap-3 rounded-full bg-surface-2 px-4 text-muted-foreground focus-within:ring-2 focus-within:ring-ring">
        <Search aria-hidden="true" className="size-4" strokeWidth={1.5} />
        <span className="sr-only">Пошук розмов</span>
        <input
          type="search"
          placeholder="Пошук розмов"
          className="w-full bg-transparent text-body text-foreground outline-none placeholder:text-muted-foreground"
        />
      </label>
      <ul className="-mx-2 flex flex-col">
        {conversations.map((c) => (
          <li key={c.name} className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-surface-2">
            <Avatar className="size-11">
              <AvatarFallback className="bg-surface-3 text-meta text-foreground">{c.initials}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="text-chat font-medium">{c.name}</p>
              <p className="truncate text-body text-muted-foreground">{c.preview}</p>
            </div>
            <div className="flex flex-col items-end gap-1.5 self-start pt-0.5">
              <span className="text-caption text-muted-foreground tabular-nums">{c.time}</span>
              {c.unread > 0 && (
                <Badge variant="count" aria-label={`${c.unread} непрочитані`}>
                  {c.unread}
                </Badge>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MusicPreview() {
  return (
    <section aria-labelledby="mock-music" className="flex flex-col gap-6 rounded-xl border bg-surface-1 p-6">
      <header className="flex items-center justify-between">
        <h2 id="mock-music" className="text-title font-normal">
          Музика
        </h2>
        <Button variant="ghost" size="icon" aria-label="Ще" className="text-muted-foreground">
          <Ellipsis strokeWidth={1.5} />
        </Button>
      </header>
      <div className="flex gap-5">
        {/* Placeholder cover: a quiet abstract, not artwork. */}
        <div
          aria-hidden="true"
          className="size-36 shrink-0 rounded-lg border"
          style={{
            background:
              'radial-gradient(120% 70% at 70% 35%, oklch(0.55 0.06 210 / 0.55), transparent 60%), radial-gradient(90% 60% at 20% 90%, oklch(0.35 0.04 220 / 0.7), transparent 70%), oklch(0.13 0.01 240)',
          }}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="text-caption font-medium tracking-eyebrow text-muted-foreground uppercase">Зараз грає</p>
          <p className="mt-2 text-lead font-medium">Midnight Echo</p>
          <p className="text-body text-muted-foreground">Ambient Session</p>
          <Button variant="ghost" size="icon" aria-label="Додати до вподобаного" className="mt-auto self-end text-muted-foreground">
            <Heart strokeWidth={1.5} />
          </Button>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Slider aria-label="Позиція відтворення" defaultValue={[44]} max={100} />
        <div className="flex justify-between text-caption text-muted-foreground tabular-nums">
          <span>2:48</span>
          <span>6:21</span>
        </div>
      </div>
      <div className="flex items-center justify-between px-1">
        <Button variant="ghost" size="icon" aria-label="Перемішати" className="text-muted-foreground">
          <Shuffle strokeWidth={1.5} />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Попередній трек">
          <SkipBack strokeWidth={1.5} />
        </Button>
        <Button
          variant="outline"
          size="icon-lg"
          aria-label="Пауза"
          className="size-14 rounded-full border-border bg-surface-2 [&_svg:not([class*=size-])]:size-5"
        >
          <Pause fill="currentColor" strokeWidth={0} />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Наступний трек">
          <SkipForward strokeWidth={1.5} />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Повтор" className="text-muted-foreground">
          <Repeat strokeWidth={1.5} />
        </Button>
      </div>
    </section>
  );
}

/**
 * Soft light placeholder so backgrounds can be judged next to cold cyan light. Deliberately shapeless:
 * no ring, no portal, no crack — the real Infinite Rift (PR C) defines the form.
 */
function StageLightPlaceholder() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute top-[-15%] left-[38%] h-[130%] w-[26%] rotate-[16deg]"
        style={{
          background: 'radial-gradient(50% 50% at 50% 50%, oklch(0.85 0.14 200 / 0.5), transparent 72%)',
          filter: 'blur(48px)',
        }}
      />
      <div
        className="absolute top-[20%] left-[54%] h-[70%] w-[10%] rotate-[24deg]"
        style={{
          background: 'radial-gradient(50% 50% at 50% 50%, oklch(0.95 0.06 200 / 0.45), transparent 75%)',
          filter: 'blur(28px)',
        }}
      />
    </div>
  );
}

export interface WorkspaceMockProps {
  /** CSS custom-property overrides applied to the whole composition (D-2 options). */
  theme?: ThemeOverrides;
  /** Caption shown in the corner of the Stage so screenshots stay self-explanatory. */
  caption: string;
}

export function WorkspaceMock({ theme, caption }: WorkspaceMockProps) {
  return (
    <div
      className="relative isolate min-h-dvh overflow-hidden bg-background text-foreground"
      style={theme as CSSProperties | undefined}
    >
      {/* Stage: full-bleed space to the right of the Dock; light placeholder sits on --stage. */}
      <div className="absolute inset-y-0 right-0 left-0 -z-10 bg-stage lg:left-[488px]">
        <StageLightPlaceholder />
      </div>

      <header className="flex h-[72px] items-center justify-between px-7">
        <div className="flex items-center gap-4">
          <MarkPlaceholder />
          <span className="text-body font-light tracking-wordmark">RIFTROOM</span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon-lg" aria-label="Пошук" className="text-muted-foreground">
            <Search strokeWidth={1.5} />
          </Button>
          <Button variant="ghost" size="icon-lg" aria-label="Сповіщення, є нові" className="relative text-muted-foreground">
            <Bell strokeWidth={1.5} />
            <span aria-hidden="true" className="absolute top-2 right-2.5 size-1.5 rounded-full bg-foreground" />
          </Button>
          <Avatar className="ml-2 size-9">
            <AvatarFallback className="bg-surface-3 text-caption">ТК</AvatarFallback>
          </Avatar>
        </div>
      </header>

      <div className="flex gap-5 px-5 pb-5 lg:h-[calc(100dvh-72px)]">
        <nav
          aria-label="Основна навігація"
          className="hidden w-[68px] shrink-0 flex-col items-center gap-2 rounded-xl border bg-surface-1/70 py-3 md:flex"
        >
          <RailButton label="Головна" active>
            <House strokeWidth={1.5} />
          </RailButton>
          <RailButton label="Чат">
            <MessageCircle strokeWidth={1.5} />
          </RailButton>
          <RailButton label="Музика">
            <Music strokeWidth={1.5} />
          </RailButton>
          <RailButton label="Друзі">
            <Users strokeWidth={1.5} />
          </RailButton>
          <div className="mt-auto">
            <RailButton label="Налаштування">
              <Settings strokeWidth={1.5} />
            </RailButton>
          </div>
        </nav>
        <aside aria-label="Віджети" className="flex w-full max-w-[380px] min-w-0 flex-col gap-5 lg:overflow-hidden">
          <ChatPreview />
          <MusicPreview />
        </aside>
        <main aria-label="Головна область" className="relative hidden flex-1 lg:block">
          <p className="absolute right-2 bottom-0 rounded-md bg-background/70 px-2 py-1 text-caption text-muted-foreground">
            {caption}
          </p>
        </main>
      </div>
    </div>
  );
}
