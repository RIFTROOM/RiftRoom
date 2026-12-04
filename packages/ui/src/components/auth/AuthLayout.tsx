import { useId, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

export interface AuthLayoutProps {
  /** The wordmark — usually a link home; the app passes its router's link. */
  brand: ReactNode;
  title: string;
  description?: ReactNode;
  /** A quiet note above the title, e.g. the "Деморежим" badge. */
  badge?: ReactNode;
  children: ReactNode;
  /** Secondary links under the form ("Створити обліковий запис", "Забули пароль?"). */
  footer?: ReactNode;
  className?: string;
}

/**
 * The page of every Auth screen (DESIGN §4, D-15 Apple-inspired Dark Minimalism): black, one narrow
 * column (≤ 400px) centred on wide screens, full width with 16px gutters on phones; no card, no
 * illustration, no 3D. It is the page's only landmark (`main`) and owns its `h1`.
 *
 * Phones: the column starts at the top and the page scrolls normally, so the software keyboard
 * never hides the field being typed into; on taller screens it is centred.
 */
export function AuthLayout({ brand, title, description, badge, children, footer, className }: AuthLayoutProps) {
  const titleId = useId();
  return (
    <main
      aria-labelledby={titleId}
      data-slot="auth-layout"
      className={cn(
        'flex min-h-dvh flex-col items-center bg-background text-foreground sm:justify-center',
        // Safe areas (Stage 4.7): never less than the design padding, never under the notch or the home indicator.
        'pt-[max(2.5rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(3rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] sm:pt-[max(4rem,env(safe-area-inset-top))] sm:pb-[max(4rem,env(safe-area-inset-bottom))]',
        className,
      )}
    >
      <div className="flex w-full max-w-[400px] flex-col gap-8">
        <div className="flex items-center justify-between gap-4">
          <div className="text-lead font-semibold tracking-[0.18em]">{brand}</div>
          {badge}
        </div>
        <header className="flex flex-col gap-2">
          <h1 id={titleId} tabIndex={-1} className="text-headline font-semibold outline-none">
            {title}
          </h1>
          {description && <div className="text-body text-muted-foreground">{description}</div>}
        </header>
        <div className="flex flex-col gap-6">{children}</div>
        {footer && <div className="flex flex-col gap-3 border-t pt-6 text-body text-muted-foreground">{footer}</div>}
      </div>
    </main>
  );
}
