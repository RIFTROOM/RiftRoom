import type { ReactNode } from 'react';
import { AppBrand, cn, glassWidget } from '@riftroom/ui';

/** Full-screen message (Not Found, errors) on a floating widget: the brand, a heading, a short text, actions. */
export function StatusScreen({ title, description, actions }: { title: string; description: ReactNode; actions?: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-content-center px-2.5 py-10 text-center">
      <div className={cn(glassWidget, 'motion-zoom grid justify-items-center gap-6 bg-glass-widget-strong p-8')}>
        <div aria-hidden="true">
          <AppBrand name="RiftRoom" />
        </div>
        <div className="grid max-w-md gap-3">
          <h1 className="text-title font-bold tracking-[-0.03em] text-foreground">{title}</h1>
          <p className="text-body text-muted-foreground">{description}</p>
        </div>
        {actions && <div className="flex flex-wrap justify-center gap-2">{actions}</div>}
      </div>
    </main>
  );
}
