import { useId, useState, type ReactNode } from 'react';
import { X, type LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '../../primitives/dialog';
import { musicFocus, MusicIconButton, MusicPill } from './controls';

export interface MusicDialogProps {
  title: string;
  description?: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}

/** The dialog of the Music page. Open as long as it is rendered. */
export function MusicDialog({ title, description, closeLabel, onClose, children }: MusicDialogProps) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        {...(description === undefined && { 'aria-describedby': undefined })}
        className="flex max-h-[85dvh] w-[min(400px,90vw)] max-w-none flex-col gap-0 overflow-y-auto rounded-[18px] border-[#ffffff24] bg-glass-dialog p-[26px] tracking-[-0.02em] text-glass-foreground sm:max-w-none"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <DialogTitle className="min-w-0 text-base leading-tight font-semibold [overflow-wrap:anywhere]">{title}</DialogTitle>
          <DialogClose asChild>
            <MusicIconButton label={closeLabel}>
              <X aria-hidden="true" strokeWidth={1.8} />
            </MusicIconButton>
          </DialogClose>
        </div>
        {description !== undefined && <DialogDescription className="mb-4 text-sm text-glass-dim">{description}</DialogDescription>}
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** A line of a dialog that does something; `pressed` — it also is on or off. */
export function MusicDialogAction({ icon: Icon, pressed, disabled, onClick, children }: { icon: LucideIcon; pressed?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn('flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-[9px] text-left text-[15px] transition-colors duration-160 hover:bg-glass-soft disabled:pointer-events-none disabled:opacity-50', musicFocus)}
    >
      <Icon aria-hidden="true" strokeWidth={1.8} className="size-[21px] shrink-0" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </button>
  );
}

export interface MusicNameFormProps {
  /** Accessible name and placeholder of the field. */
  label: string;
  submitLabel: string;
  initial?: string;
  maxLength: number;
  onSubmit: (name: string) => Promise<unknown> | void;
}

/** A name for a playlist, new or old. */
export function MusicNameForm({ label, submitLabel, initial = '', maxLength, onSubmit }: MusicNameFormProps) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const fieldId = useId();
  const submit = async () => {
    if (busy || name.trim() === '') return;
    setBusy(true);
    try {
      await onSubmit(name.trim());
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <label htmlFor={fieldId} className="text-sm text-glass-dim">
        {label}
      </label>
      <input
        id={fieldId}
        required
        maxLength={maxLength}
        value={name}
        onChange={(event) => setName(event.target.value)}
        className={cn('mt-2 mb-4 w-full rounded-[10px] border border-[#ffffff75] bg-[#0003] p-3 text-base text-primary', musicFocus)}
      />
      <MusicPill type="submit" variant="primary" disabled={busy}>
        {submitLabel}
      </MusicPill>
    </form>
  );
}

/** What has just happened, in a few words over the player. Always there, so that a screen reader hears every change. */
export function MusicToast({ children }: { children: string | null }) {
  return (
    <output data-slot="music-toast" className="pointer-events-none absolute inset-x-0 bottom-[calc(var(--app-dock)+10px)] z-20 flex justify-center">
      {children !== null && <span key={children} className="motion-rise w-max max-w-[90%] rounded-3xl bg-[#eeeeee] px-5 py-2.5 text-center text-sm text-[#111111]">{children}</span>}
    </output>
  );
}
