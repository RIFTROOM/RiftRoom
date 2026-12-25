import { useCallback, useMemo, useState } from 'react';
import { MusicHero, MusicViewLink, TrackGrid, TrackList, TrackListStatus } from '@riftroom/ui';
import { dailyPick } from '../domain/daily-pick';
import type { Track, TrackId } from '../domain/track';
import { useMusicModule } from './context';
import { listLabels, pageCopy } from './copy';
import { asTrackId, useCurrentTrack, useMusic } from './hooks';
import { toItem, toRow } from './items';
import { useMusicPage } from './page-context';

const FOR_YOU = 5;
const RECENT = 5;
const DAILY = 3;

const idsOf = (tracks: readonly Track[]): TrackId[] => tracks.map(({ id }) => id);
const today = () => new Date().toLocaleDateString('sv');

/** The front page of Music: a track of the day, covers from the catalogue, and what was played last. */
export function HomeView() {
  const { useCases } = useMusicModule();
  const { links, openTrack } = useMusicPage();
  const { tracks: catalogue, status } = useMusic((state) => state.shelves.catalogue);
  const recent = useMusic((state) => state.shelves.recent.tracks);
  const liked = useMusic((state) => state.liked);
  const current = useCurrentTrack();
  const [day] = useState(today);
  // The order of the day: the first is the pick, the next ones are "for you", then the daily list.
  const { picked, hero, forYou, daily } = useMemo(() => {
    const tracks = dailyPick(catalogue, 1 + FOR_YOU + DAILY, day);
    const rest = tracks.slice(1);
    return { picked: tracks, hero: tracks[0], forYou: rest.slice(0, FOR_YOU), daily: rest.length > FOR_YOU ? rest.slice(FOR_YOU) : dailyPick(catalogue, DAILY, `${day}+`) };
  }, [catalogue, day]);
  const rows = recent.length > 0 ? recent.slice(0, RECENT) : daily;
  const items = rows.map((track) => toRow(track, liked));

  // Anything pressed here goes on with the rest of its own list.
  const playFrom = (list: readonly Track[]) => (id: string) => useCases.playList(idsOf(list), asTrackId(id));
  const like = useCallback((id: string) => useCases.toggleLike(asTrackId(id)), [useCases]);

  if (!hero) {
    return status === 'error' ? (
      <TrackListStatus action={{ label: pageCopy.retry, onPress: () => useCases.loadMore('catalogue') }}>
        <p role="alert">{pageCopy.listFailed}</p>
      </TrackListStatus>
    ) : (
      <TrackListStatus>
        <p>{status === 'ready' ? pageCopy.emptyCatalogue : pageCopy.loading}</p>
      </TrackListStatus>
    );
  }
  const heading = 'mt-[30px] mb-[17px] flex items-center justify-between gap-3 @max-music-phone/music:mt-6 @max-music-phone/music:mb-[15px]';
  const title = 'text-2xl leading-[1.12] font-bold tracking-[-0.04em] @max-music-phone/music:text-[21px]';
  return (
    <>
      <MusicHero
        eyebrow={pageCopy.pick}
        track={toRow(hero, liked)}
        isPlaying={current?.id === hero.id && current.isPlaying}
        labels={{ ...listLabels, listen: pageCopy.listen }}
        onPlay={() => playFrom(picked)(hero.id)}
        onLike={() => like(hero.id)}
        onMore={() => openTrack(hero.id)}
      />
      {forYou.length > 0 && (
        <section>
          <div className={heading}>
            <h3 id="music-for-you" className={title}>
              {pageCopy.forYou}
            </h3>
            <MusicViewLink view="library" links={links} className="rounded-md py-1 text-sm text-[#dedee5] outline-none hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-music-focus">
              {pageCopy.allTracks}
            </MusicViewLink>
          </div>
          <TrackGrid labelledBy="music-for-you" tracks={forYou.map(toItem)} current={current} labels={listLabels} onPlay={playFrom(forYou)} />
        </section>
      )}
      <section>
        <div className={heading}>
          <h3 id="music-recent" className={title}>
            {recent.length > 0 ? pageCopy.recentlyPlayed : pageCopy.daily}
          </h3>
        </div>
        <TrackList labelledBy="music-recent" tracks={items} current={current} labels={listLabels} onPlay={playFrom(rows)} onLike={like} onMore={openTrack} />
      </section>
    </>
  );
}
