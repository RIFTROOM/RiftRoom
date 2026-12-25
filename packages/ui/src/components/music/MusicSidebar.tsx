import type { ReactNode } from 'react';
import { Plus, type LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';
import { musicFocus, MusicIconButton, MusicViewLink, type MusicLinks } from './controls';
import { ActivePlate } from '../shell/ActivePlate';
import { AppBrand } from '../shell/AppBrand';
import { glassWidget } from '../shell/glass';
import { TrackCover } from './TrackCover';

export interface MusicSection {
  view: string;
  label: string;
  icon: LucideIcon;
}

export interface MusicPlaylistItem {
  id: string;
  view: string;
  title: string;
  coverUrl?: string;
}

/** On the 72 px rail a name is for screen readers and the tooltip only. */
const name = 'min-w-0 truncate @max-app-rail/app:sr-only';
const link = cn(
  'flex shrink-0 items-center rounded-[11px] transition-colors duration-160 hover:bg-glass-soft hover:text-primary aria-[current=page]:bg-transparent aria-[current=page]:text-primary @max-app-rail/app:justify-center @max-app-rail/app:gap-0 @max-app-rail/app:px-0',
  musicFocus,
);

export function MusicSectionLink({ section: { view, label, icon: Icon }, current, links, className }: { section: MusicSection; current: string; links: MusicLinks; className?: string }) {
  return (
    <MusicViewLink
      view={view}
      links={links}
      title={label}
      aria-current={view === current ? 'page' : undefined}
      className={cn(link, 'mb-[3px] h-11 w-full gap-[13px] px-[13px] text-[15px] text-[#cdcdd3] @max-app-tight/app:text-sm', className)}
    >
      <Icon aria-hidden="true" strokeWidth={1.8} className="size-[21px] shrink-0" />
      <span className={name}>{label}</span>
    </MusicViewLink>
  );
}

export interface MusicSidebarProps {
  /** Accessible name of the navigation, e.g. "Розділи музики". */
  label: string;
  brand: string;
  /** Where the brand leads. */
  homeView: string;
  sections: readonly MusicSection[];
  /** Under the playlists: the queue, the sound. */
  footerSections: readonly MusicSection[];
  /** The open view. */
  current: string;
  links: MusicLinks;
  playlistsLabel: string;
  playlists: readonly MusicPlaylistItem[];
  createLabel: string;
  /** Not given — nobody is signed in. */
  onCreate?: () => void;
  /** Said under the heading instead of the list, e.g. that it could not be loaded. */
  note?: ReactNode;
}

/** The floating sidebar: sections of Music and the listener's playlists. The strip at its foot belongs to the app's own navigation. */
export function MusicSidebar({ label, brand, homeView, sections, footerSections, current, links, playlistsLabel, playlists, createLabel, onCreate, note }: MusicSidebarProps) {
  return (
    <nav
      aria-label={label}
      data-slot="music-sidebar"
      className={cn(
        glassWidget,
        'absolute top-(--app-edge) bottom-(--app-dock) left-(--app-edge) z-10 flex w-(--app-side) flex-col px-[13px] pb-[62px] @max-app-tight/app:px-2.5 @max-app-rail/app:pb-[146px] @max-app-phone/app:hidden',
      )}
    >
      <MusicViewLink view={homeView} links={links} title={brand} className={cn(link, 'my-3 h-[50px] px-3.5 hover:bg-transparent')}>
        <AppBrand name={brand} rail />
      </MusicViewLink>
      <div className="motion-cascade relative -mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-1 [--motion-step:24ms] [scrollbar-width:none]">
        <ActivePlate />
        {sections.map((section) => (
          <MusicSectionLink key={section.view} section={section} current={current} links={links} />
        ))}
        <div className="flex items-center justify-between gap-3 pt-5 pr-1 pb-2 pl-[13px] text-sm font-medium @max-app-rail/app:justify-center @max-app-rail/app:px-0 @max-app-rail/app:pt-3">
          <h3 className={name}>{playlistsLabel}</h3>
          {onCreate && (
            <MusicIconButton label={createLabel} onClick={onCreate}>
              <Plus aria-hidden="true" strokeWidth={1.8} />
            </MusicIconButton>
          )}
        </div>
        {note}
        <ul>
          {playlists.map((playlist) => (
            <li key={playlist.id}>
              <MusicViewLink
                view={playlist.view}
                links={links}
                title={playlist.title}
                aria-current={playlist.view === current ? 'page' : undefined}
                className={cn(link, 'h-12 w-full gap-[11px] rounded-[10px] px-2.5 text-sm font-semibold text-[#ccd0d8]')}
              >
                <TrackCover track={{ id: playlist.id, coverUrl: playlist.coverUrl }} className="size-[34px] rounded-[7px]" />
                <span className={name}>{playlist.title}</span>
              </MusicViewLink>
            </li>
          ))}
        </ul>
        <div className="mt-auto pt-[22px]">
          {footerSections.map((section) => (
            <MusicSectionLink key={section.view} section={section} current={current} links={links} />
          ))}
        </div>
      </div>
    </nav>
  );
}

export interface MusicTabsProps {
  label: string;
  sections: readonly MusicSection[];
  current: string;
  links: MusicLinks;
  /** Everything that has no tab of its own. */
  more: { label: string; icon: LucideIcon; onOpen: () => void };
}

const tab = cn('flex h-[calc(100%-12px)] min-w-11 cursor-pointer flex-col items-center justify-center gap-[3px] rounded-xl px-1 text-xs text-[#c2c2c9] aria-[current=page]:text-primary [&_svg]:size-[21px]', musicFocus);

/** The same sections for a thumb: a floating bar under the player on a phone. */
export function MusicTabs({ label, sections, current, links, more }: MusicTabsProps) {
  return (
    <nav
      aria-label={label}
      data-slot="music-tabs"
      className={cn(glassWidget, 'absolute inset-x-(--app-edge) bottom-(--app-bottom) z-10 hidden h-(--app-tabs) items-center justify-evenly rounded-[18px] bg-[#121215a6] @max-app-phone/app:flex')}
    >
      <ActivePlate className="rounded-xl" />
      {sections.map(({ view, label: text, icon: Icon }) => (
        <MusicViewLink key={view} view={view} links={links} aria-current={view === current ? 'page' : undefined} className={cn(tab, 'relative')}>
          <Icon aria-hidden="true" strokeWidth={1.8} />
          {text}
        </MusicViewLink>
      ))}
      <button type="button" aria-haspopup="dialog" onClick={more.onOpen} className={tab}>
        <more.icon aria-hidden="true" strokeWidth={1.8} />
        {more.label}
      </button>
    </nav>
  );
}
