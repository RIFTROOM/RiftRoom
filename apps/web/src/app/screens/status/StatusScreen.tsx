import type { ReactNode } from 'react';
import { Rift } from '@riftroom/ui';

/** Full-screen message on black (Not Found, errors): compact Rift, a heading, a short text, actions. */
export function StatusScreen({ title, description, actions }: { title: string; description: ReactNode; actions?: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-6 bg-background px-4 py-10 text-center">
      <Rift variant="compact" />
      <div className="grid max-w-md gap-3">
        <h1 className="text-title font-semibold text-foreground">{title}</h1>
        <p className="text-body text-muted-foreground">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap justify-center gap-2">{actions}</div>}
    </main>
  );
}
