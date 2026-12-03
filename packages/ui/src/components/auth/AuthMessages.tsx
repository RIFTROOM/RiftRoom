import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck } from 'lucide-react';

export interface AuthMessagesProps {
  /** The form's error (an operation that was refused) — announced assertively. */
  error?: ReactNode;
  /** Progress or success ("Входимо…", "Пароль оновлено") — announced politely. */
  status?: ReactNode;
}

/**
 * The two live regions of an Auth form. Both are ALWAYS in the DOM (empty when silent), so screen
 * readers announce a message when it appears — a live region inserted together with its text is
 * often missed. Empty regions take no space, so nothing shifts until there is something to say.
 */
export function AuthMessages({ error, status }: AuthMessagesProps) {
  return (
    <>
      <div role="alert" data-slot="auth-error">
        {error ? (
          <p className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-surface-1 px-3.5 py-3 text-body text-foreground">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" strokeWidth={1.75} />
            <span>{error}</span>
          </p>
        ) : null}
      </div>
      <output data-slot="auth-status" className="block">
        {status ? (
          <p className="flex items-start gap-2.5 rounded-lg bg-surface-1 px-3.5 py-3 text-body text-foreground">
            <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} />
            <span>{status}</span>
          </p>
        ) : null}
      </output>
    </>
  );
}

export interface DemoCodeProps {
  /** E.g. "Демокод підтвердження". */
  label: string;
  code: string;
  /** Why it is shown here: nothing was sent anywhere. */
  description: ReactNode;
}

/**
 * The demo confirmation code, shown on the screen because the demo sends no email (MVP.md). Plain
 * text in a quiet panel — selectable and copyable; digits grouped for reading, read as digits.
 */
export function DemoCode({ label, code, description }: DemoCodeProps) {
  return (
    <div data-slot="demo-code" className="flex flex-col gap-2 rounded-lg border border-dashed bg-surface-1 px-4 py-3.5">
      <span className="text-caption text-muted-foreground">{label}</span>
      <span className="font-mono text-title tracking-[0.3em] text-foreground tabular-nums" data-testid="demo-code">
        {code}
      </span>
      <span className="text-caption text-muted-foreground">{description}</span>
    </div>
  );
}
