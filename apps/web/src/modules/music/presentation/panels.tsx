import { useEffect, useMemo } from 'react';
import {
  Equalizer,
  Heart,
  Image,
  LyricsText,
  MicVocal,
  MusicIconButton,
  musicPill,
  MusicViewHeader,
  MusicViewLink,
  NowPlayingView,
  Repeat,
  Shuffle,
  SlidersHorizontal,
  SoundEffects,
  TrackListStatus,
  X,
} from '@riftroom/ui';
import { BAND_STEP_DB, EQUALIZER_BANDS_HZ, SOUND_EFFECTS, SOUND_PRESETS, type SoundEffect, type SoundPreset } from '../../playback';
import { currentItem } from '../domain/queue';
import { lineAt, type Lyrics } from '../domain/lyrics';
import { useMusicModule } from './context';
import { effectNames, equalizerLabels, pageCopy, playerLabels, presetNames, soundCopy, viewTitles } from './copy';
import { useMusic, usePlayer, useSound } from './hooks';
import { toItem } from './items';
import { useMusicPage } from './page-context';

function PanelHeader({ title }: { title: string }) {
  const { closePanel } = useMusicPage();
  return (
    <MusicViewHeader
      title={title}
      actions={
        <MusicIconButton label={pageCopy.close} onClick={closePanel}>
          <X aria-hidden="true" strokeWidth={1.8} />
        </MusicIconButton>
      }
    />
  );
}

/** Re-renders when the line changes, not with every tick of the time. */
function Verses({ lyrics }: { lyrics: Lyrics }) {
  const { useCases } = useMusicModule();
  const current = usePlayer((state) => lineAt(lyrics, state.positionMs));
  return <LyricsText label={viewTitles.lyrics} lines={lyrics.lines} current={current} onLine={useCases.playFromLine} />;
}

/** The current track on the whole page: its cover, or its text. */
export function NowView({ text }: { text: boolean }) {
  const { useCases } = useMusicModule();
  const { links } = useMusicPage();
  const track = useMusic((state) => currentItem(state.queue)?.track ?? null);
  const liked = useMusic((state) => track !== null && state.liked[track.id] === true);
  const words = useMusic((state) => state.text);
  const shuffled = usePlayer((state) => state.shuffled);
  const repeat = usePlayer((state) => state.repeatOne);

  // The text is asked for when it is wanted, for every next track too.
  useEffect(() => {
    if (text && track) void useCases.loadText();
  }, [useCases, text, track]);

  const title = <PanelHeader title={text ? viewTitles.lyrics : viewTitles.now} />;
  if (!track) {
    return (
      <>
        {title}
        <TrackListStatus>
          <p>{pageCopy.queueEmpty}</p>
        </TrackListStatus>
      </>
    );
  }
  const mine = words?.trackId === track.id ? words : null;
  const verses = !text ? undefined : mine?.status === 'ready' && mine.lyrics ? (
    <Verses key={track.id} lyrics={mine.lyrics} />
  ) : (
    <TrackListStatus {...(mine?.status === 'error' && { action: { label: pageCopy.retry, onPress: () => void useCases.loadText() } })}>
      <p role={mine?.status === 'error' ? 'alert' : undefined}>{mine?.status === 'none' ? pageCopy.lyricsNone : mine?.status === 'error' ? pageCopy.lyricsFailed : pageCopy.loading}</p>
    </TrackListStatus>
  );
  return (
    <>
      {title}
      <NowPlayingView track={toItem(track)} text={verses} note={text && mine?.lyrics ? (mine.lyrics.synced ? pageCopy.lyricsSynced : pageCopy.lyricsPlain) : undefined}>
        <MusicIconButton label={playerLabels.like} pressed={liked} onClick={() => useCases.toggleLike(track.id)}>
          <Heart aria-hidden="true" strokeWidth={1.8} fill={liked ? 'currentColor' : 'none'} />
        </MusicIconButton>
        <MusicViewLink view={text ? 'now' : 'lyrics'} links={links} className={musicPill()}>
          {text ? <Image aria-hidden="true" strokeWidth={1.8} /> : <MicVocal aria-hidden="true" strokeWidth={1.8} />}
          {text ? pageCopy.cover : pageCopy.text}
        </MusicViewLink>
        <MusicViewLink view="sound" links={links} className={musicPill()}>
          <SlidersHorizontal aria-hidden="true" strokeWidth={1.8} />
          {viewTitles.sound}
        </MusicViewLink>
        {/* On a phone the player has no room for these two. */}
        <MusicIconButton label={playerLabels.shuffle} pressed={shuffled} onClick={useCases.toggleShuffle} className="hidden @max-music-phone/music:inline-flex">
          <Shuffle aria-hidden="true" strokeWidth={1.8} />
        </MusicIconButton>
        <MusicIconButton label={playerLabels.repeat} pressed={repeat} onClick={useCases.toggleRepeat} className="hidden @max-music-phone/music:inline-flex">
          <Repeat aria-hidden="true" strokeWidth={1.8} />
        </MusicIconButton>
      </NowPlayingView>
    </>
  );
}

const PRESETS = SOUND_PRESETS.map((id) => ({ id, label: presetNames[id] }));
const EFFECTS = SOUND_EFFECTS.map((id) => ({ id, label: effectNames[id] }));
const caption = (hz: number) => (hz >= 1_000 ? `${hz / 1_000}k` : String(hz));

/** The equalizer with the live spectrum, and the effects. */
export function SoundView() {
  const { sound } = useMusicModule();
  const { enabled, bands, preset, effect, amount, compensationDb, supported } = useSound();
  const playing = usePlayer((state) => state.phase === 'playing');
  // The spectrum needs the audio graph: from now on the sound goes through it.
  useEffect(() => sound.activate(), [sound]);
  const items = useMemo(() => EQUALIZER_BANDS_HZ.map((hz, index) => ({ id: String(hz), caption: caption(hz), label: soundCopy.band(hz), value: bands[index]! })), [bands]);
  return (
    <>
      <PanelHeader title={viewTitles.sound} />
      <Equalizer
        labels={equalizerLabels}
        enabled={enabled}
        bands={items}
        step={BAND_STEP_DB}
        presets={PRESETS}
        preset={preset}
        compensationDb={compensationDb}
        playing={playing}
        readSpectrum={sound.readSpectrum}
        note={supported ? undefined : soundCopy.unsupported}
        onEnabled={sound.setEnabled}
        onBand={sound.setBand}
        onPreset={(id) => sound.setPreset(id as SoundPreset)}
        onReset={sound.reset}
      />
      <SoundEffects labels={{ title: soundCopy.effects, amount: soundCopy.amount }} effects={EFFECTS} effect={effect} amount={amount} onEffect={(id) => sound.setEffect(id as SoundEffect)} onAmount={sound.setAmount} />
    </>
  );
}
