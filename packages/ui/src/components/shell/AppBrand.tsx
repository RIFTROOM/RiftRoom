import { AudioLines } from 'lucide-react';
import { cn } from '../../lib/utils';

/** The mark and the name. `rail` — on the 72 px rail the name is for screen readers only. */
export function AppBrand({ name, rail = false, className }: { name: string; rail?: boolean; className?: string }) {
  return (
    <span className={cn('flex min-w-0 items-center gap-2.5 text-[23px] font-bold tracking-[-1.2px] text-primary @max-app-tight/app:text-[21px]', className)}>
      <AudioLines aria-hidden="true" strokeWidth={2.6} className="size-[33px] shrink-0" />
      <span className={cn('min-w-0 truncate', rail && '@max-app-rail/app:sr-only')}>{name}</span>
    </span>
  );
}
