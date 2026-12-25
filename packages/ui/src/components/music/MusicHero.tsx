import { Ellipsis, Heart, Pause, Play } from 'lucide-react';
import { MusicIconButton, MusicPill } from './controls';
import { TrackCover } from './MusicWidget';
import type { TrackListLabels, TrackRowItem } from './TrackList';

export interface MusicHeroProps {
  /** e.g. "Вибір RiftRoom". */
  eyebrow: string;
  track: TrackRowItem;
  isPlaying: boolean;
  labels: Pick<TrackListLabels, 'likeTrack' | 'trackActions'> & { listen: string; pause: string };
  onPlay: () => void;
  onLike: () => void;
  onMore: () => void;
}

/** One track over its own cover at the top of the Music page. */
export function MusicHero({ eyebrow, track, isPlaying, labels, onPlay, onLike, onMore }: MusicHeroProps) {
  const icon = 'size-11 border border-[#ffffff2e] bg-[#0e1a2b80] text-primary @max-music-phone/music:size-[39px]';
  return (
    <section
      aria-label={eyebrow}
      data-slot="music-hero"
      className="relative isolate flex min-h-[clamp(250px,22cqw,364px)] items-center overflow-hidden rounded-[22px] p-[clamp(28px,3.2cqw,54px)] @max-music-tight/music:min-h-[225px] @max-music-phone/music:min-h-[224px] @max-music-phone/music:rounded-2xl @max-music-phone/music:p-[23px]"
    >
      <TrackCover track={track} eager className="absolute inset-0 -z-20 size-full rounded-none" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 rounded-[inherit] bg-[linear-gradient(90deg,#030811df,#03081199_45%,#03081133)] shadow-[inset_0_0_0_1px_#ffffff12]" />
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-[0.15em] text-music-eyebrow uppercase @max-music-phone/music:text-[11px]">{eyebrow}</p>
        <h3 className="mt-3 mb-1 line-clamp-2 pb-[0.08em] text-[clamp(40px,5.3cqw,84px)] leading-[1.06] font-bold tracking-[-0.066em] [overflow-wrap:anywhere] @max-music-phone/music:text-[38px]">{track.title}</h3>
        <p className="text-[17px] text-[#d6e1ea] @max-music-phone/music:text-[15px]">
          {track.artist}
          {track.genre && <> · {track.genre}</>}
        </p>
        <div className="mt-[25px] flex items-center gap-3 @max-music-phone/music:mt-[18px] @max-music-phone/music:gap-2">
          <MusicPill variant="primary" onClick={onPlay} className="h-11 px-[23px] text-[15px] @max-music-phone/music:h-[39px] @max-music-phone/music:px-4">
            {isPlaying ? <Pause aria-hidden="true" fill="currentColor" strokeWidth={0} /> : <Play aria-hidden="true" fill="currentColor" strokeWidth={0} />}
            {isPlaying ? labels.pause : labels.listen}
          </MusicPill>
          <MusicIconButton label={labels.likeTrack(track.title)} pressed={track.liked} onClick={onLike} className={icon}>
            <Heart aria-hidden="true" strokeWidth={1.8} fill={track.liked ? 'currentColor' : 'none'} />
          </MusicIconButton>
          <MusicIconButton label={labels.trackActions(track.title)} aria-haspopup="dialog" onClick={onMore} className={icon}>
            <Ellipsis aria-hidden="true" strokeWidth={2.4} />
          </MusicIconButton>
        </div>
      </div>
    </section>
  );
}
