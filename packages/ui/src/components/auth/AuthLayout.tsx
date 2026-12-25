import { useId, type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { glassWidget } from '../shell/glass';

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
 * The page of every Auth screen (DESIGN §4, D-18): one floating widget with a narrow column over the AppBackdrop, centred
 * on wide screens, almost full width on phones. It is the page's only landmark (`main`) and owns its `h1`.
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
        'flex min-h-dvh flex-col items-center text-foreground sm:justify-center',
        // Safe areas (Stage 4.7): never less than the design padding, never under the notch or the home indicator.
        'pt-[max(0.625rem,env(safe-area-inset-top))] pr-[max(0.625rem,env(safe-area-inset-right))] pb-[max(0.625rem,env(safe-area-inset-bottom))] pl-[max(0.625rem,env(safe-area-inset-left))] sm:pt-[max(2rem,env(safe-area-inset-top))] sm:pb-[max(2rem,env(safe-area-inset-bottom))]',
        className,
      )}
    >
      <div className={cn(glassWidget, 'motion-zoom flex w-full max-w-[464px] flex-col gap-7 bg-glass-widget-strong px-5 py-6 sm:p-8')}>
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">{brand}</div>
          {badge}
        </div>
        <header className="flex flex-col gap-2">
          <h1 id={titleId} tabIndex={-1} className="text-[30px] leading-[1.12] font-bold tracking-[-0.04em] outline-none">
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
