import { Heart, Pause, Play } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useChanged } from '../../lib/use-changed';

/** Filled when it is liked, with a beat at the moment it becomes so. */
export function LikeHeart({ liked, strokeWidth = 1.8 }: { liked: boolean; strokeWidth?: number }) {
  const changed = useChanged(liked);
  return <Heart aria-hidden="true" strokeWidth={strokeWidth} fill={liked ? 'currentColor' : 'none'} className={cn(changed && liked && 'motion-pop')} />;
}

/** What a press will do: one icon takes the place of the other. */
export function PlayPause({ isPlaying }: { isPlaying: boolean }) {
  const changed = useChanged(isPlaying);
  const Icon = isPlaying ? Pause : Play;
  return <Icon key={String(isPlaying)} aria-hidden="true" fill="currentColor" strokeWidth={0} className={cn(changed && 'motion-swap')} />;
}

/** The track that plays now, in a list. */
export function PlayingBars({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" data-slot="playing-bars" className={cn('motion-bars flex size-[18px] items-end gap-[3px]', className)}>
      <span className="h-[70%] flex-1 rounded-full bg-primary" />
      <span className="h-full flex-1 rounded-full bg-primary" />
      <span className="h-[55%] flex-1 rounded-full bg-primary" />
      <span className="h-[85%] flex-1 rounded-full bg-primary" />
    </span>
  );
}
