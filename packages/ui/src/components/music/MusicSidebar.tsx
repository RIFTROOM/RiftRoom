import type { ReactNode } from 'react';
import { AudioLines, Plus, type LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';
import { musicFocus, MusicIconButton, MusicViewLink, type MusicLinks } from './controls';
import { musicWidget } from './MusicShell';
import { TrackCover } from './MusicWidget';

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
const name = 'min-w-0 truncate @max-music-rail/music:sr-only';
const link = cn(
  'flex shrink-0 items-center rounded-[11px] transition-colors duration-160 hover:bg-music-soft hover:text-primary aria-[current=page]:bg-music-active aria-[current=page]:text-primary @max-music-rail/music:justify-center @max-music-rail/music:gap-0 @max-music-rail/music:px-0',
  musicFocus,
);

export function MusicSectionLink({ section: { view, label, icon: Icon }, current, links, className }: { section: MusicSection; current: string; links: MusicLinks; className?: string }) {
  return (
    <MusicViewLink
      view={view}
      links={links}
      title={label}
      aria-current={view === current ? 'page' : undefined}
      className={cn(link, 'mb-[3px] h-11 w-full gap-[13px] px-[13px] text-[15px] text-[#cdcdd3] @max-music-tight/music:text-sm', className)}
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
        musicWidget,
        'absolute top-(--music-edge) bottom-(--music-dock) left-(--music-edge) z-10 flex w-(--music-side) flex-col px-[13px] pb-[62px] @max-music-tight/music:px-2.5 @max-music-rail/music:pb-[146px] @max-music-phone/music:hidden',
      )}
    >
      <MusicViewLink view={homeView} links={links} title={brand} className={cn(link, 'my-3 h-[50px] gap-2.5 px-3.5 text-[23px] font-bold tracking-[-1.2px] text-primary hover:bg-transparent @max-music-tight/music:text-[21px]')}>
        <AudioLines aria-hidden="true" strokeWidth={2.6} className="size-[33px] shrink-0" />
        <span className={name}>{brand}</span>
      </MusicViewLink>
      <div className="-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-1 [scrollbar-width:none]">
        {sections.map((section) => (
          <MusicSectionLink key={section.view} section={section} current={current} links={links} />
        ))}
        <div className="flex items-center justify-between gap-3 pt-5 pr-1 pb-2 pl-[13px] text-sm font-medium @max-music-rail/music:justify-center @max-music-rail/music:px-0 @max-music-rail/music:pt-3">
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

const tab = cn('flex h-full min-w-11 cursor-pointer flex-col items-center justify-center gap-[3px] rounded-xl px-1 text-xs text-[#c2c2c9] aria-[current=page]:text-primary [&_svg]:size-[21px]', musicFocus);

/** The same sections for a thumb: a floating bar under the player on a phone. */
export function MusicTabs({ label, sections, current, links, more }: MusicTabsProps) {
  return (
    <nav
      aria-label={label}
      data-slot="music-tabs"
      className={cn(musicWidget, 'absolute inset-x-(--music-edge) bottom-(--music-bottom) z-10 hidden h-(--music-tabs) items-center justify-evenly rounded-[18px] bg-[#121215a6] @max-music-phone/music:flex')}
    >
      {sections.map(({ view, label: text, icon: Icon }) => (
        <MusicViewLink key={view} view={view} links={links} aria-current={view === current ? 'page' : undefined} className={tab}>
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
