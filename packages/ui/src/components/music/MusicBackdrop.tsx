import { useState } from 'react';
import { cn } from '../../lib/utils';
import { measureDimming } from './backdrop';

interface Layer {
  readonly url: string;
  /** null — still loading: the previous picture stays until this one is ready. */
  readonly dimming: number | null;
}

/**
 * The blurred cover behind the whole Music page. The next cover fades in over the previous one, and only once it has
 * loaded; without a cover — a neutral grey. Decorative.
 */
export function MusicBackdrop({ coverUrl }: { coverUrl: string | null }) {
  const [layers, setLayers] = useState<readonly Layer[]>([]);
  const wanted = layers.at(-1)?.url ?? null;
  // At most two pictures: the one that is shown and the one that replaces it.
  if (coverUrl !== null && coverUrl !== wanted) setLayers([...layers.filter(({ dimming }) => dimming !== null).slice(-1), { url: coverUrl, dimming: null }]);

  const live = coverUrl !== null && layers.some(({ dimming }) => dimming !== null);
  const newest = layers.findLast(({ dimming }) => dimming !== null);
  return (
    <div
      aria-hidden="true"
      data-slot="music-backdrop"
      data-live={live}
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-(--music-base) bg-[radial-gradient(ellipse_at_56%_-20%,#68686b_0%,#474749_44%,#272729_95%)]"
    >
      {layers.map(({ url, dimming }) => (
        <img
          key={url}
          src={url}
          alt=""
          decoding="async"
          onLoad={({ currentTarget }) => {
            const measured = measureDimming(currentTarget);
            setLayers((now) => now.map((layer) => (layer.url === url ? { url, dimming: measured } : layer)));
          }}
          style={{ filter: `blur(clamp(36px, 5cqw, 96px)) saturate(1.18) brightness(${dimming ?? 1})` }}
          className={cn('absolute -inset-[10%] size-[120%] max-w-none object-cover transition-opacity duration-650 ease-[ease]', live && url === newest?.url ? 'opacity-100' : 'opacity-0')}
        />
      ))}
      <div className="absolute inset-0 bg-[linear-gradient(165deg,rgba(12,12,16,0.28),rgba(13,13,15,0.32)_42%,rgba(10,10,13,0.63))]" />
      <div
        className={cn(
          'absolute inset-0 bg-[linear-gradient(165deg,rgba(11,11,18,0.24),rgba(11,11,17,0.24)_48%,rgba(9,9,14,0.24))] transition-opacity duration-600',
          live ? 'opacity-100' : 'opacity-0',
        )}
      />
    </div>
  );
}
