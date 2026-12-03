import { useId, useState, type ComponentProps, type KeyboardEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Input } from '../../primitives/input';

export interface PasswordInputLabels {
  /** Name of the toggle, e.g. "Показати пароль" (`aria-pressed` tells its state). */
  toggle: string;
  /** Shown while Caps Lock is on, e.g. "Увімкнено Caps Lock". */
  capsLock: string;
}

export type PasswordInputProps = Omit<ComponentProps<typeof Input>, 'type'> & {
  labels: PasswordInputLabels;
};

/**
 * A password field with a show / hide toggle (`aria-pressed`) and a Caps Lock hint (DESIGN §4).
 * Copy and paste are never blocked; `autoComplete` comes from the caller (`current-password` /
 * `new-password`) so password managers fill and save it. The value never leaves this input except
 * through the form that owns it.
 */
export function PasswordInput({ labels, className, onKeyDown, onKeyUp, onBlur, disabled, 'aria-describedby': describedBy, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const fallbackId = useId();
  const inputId = props.id ?? fallbackId;
  const capsId = `${inputId}-caps`;
  const readCapsLock = (event: KeyboardEvent<HTMLInputElement>) => setCapsLock(event.getModifierState?.('CapsLock') ?? false);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Input
          {...props}
          id={inputId}
          type={visible ? 'text' : 'password'}
          disabled={disabled}
          // Never auto-corrected or capitalised when shown as text.
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={[describedBy, capsLock ? capsId : undefined].filter(Boolean).join(' ') || undefined}
          className={cn('pr-12', className)}
          onKeyDown={(event) => {
            readCapsLock(event);
            onKeyDown?.(event);
          }}
          onKeyUp={(event) => {
            readCapsLock(event);
            onKeyUp?.(event);
          }}
          onBlur={(event) => {
            setCapsLock(false);
            onBlur?.(event);
          }}
        />
        <button
          type="button"
          aria-label={labels.toggle}
          aria-pressed={visible}
          aria-controls={inputId}
          disabled={disabled}
          onClick={() => setVisible((value) => !value)}
          className="absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center rounded-r-md text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
        >
          {visible ? <EyeOff aria-hidden="true" className="size-4" strokeWidth={1.75} /> : <Eye aria-hidden="true" className="size-4" strokeWidth={1.75} />}
        </button>
      </div>
      {capsLock && (
        <p id={capsId} className="text-caption text-muted-foreground">
          {labels.capsLock}
        </p>
      )}
    </div>
  );
}
