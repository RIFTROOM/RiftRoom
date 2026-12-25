import { useEffect, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { AppBrand, AuthLayout, Badge, Button, Field, FieldDescription, FieldLabel, Input, LoaderCircle, PasswordInput, cn } from '@riftroom/ui';
import type { FieldErrors, FieldName } from '../domain/forms';
import { readLinkToken } from '../domain/link-token';
import { sanitizeReturnTo } from '../domain/return-to';
import { useAuthModule, useAuthState } from './context';
import { copy, fieldErrorText, passwordLabels } from './copy';

/*
 * Building blocks shared by the Auth screens: the page, fields wired for screen readers and password
 * managers, the submit button with its busy state, and the route guards.
 */

const linkClass =
  'rounded-sm text-foreground underline decoration-border-strong underline-offset-4 outline-none transition-colors hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

export function AuthLink({ to, children, className }: { to: string; children: ReactNode; className?: string }) {
  return (
    <Link to={to} className={cn(linkClass, className)}>
      {children}
    </Link>
  );
}

/** Another site, in a new tab: the form stays as it is. */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
      {children}
    </a>
  );
}

/** Is the adapter the demo one? (It is the only one with a credential-less session.) */
export function useIsDemo(): boolean {
  return useAuthModule().useCases.canStartDemoSession;
}

export function AuthPage({ title, description, children, footer }: { title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const demo = useIsDemo();
  return (
    <AuthLayout
      brand={
        <Link to="/" aria-label={copy.brand} className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
          <AppBrand name="RiftRoom" />
        </Link>
      }
      badge={
        demo ? (
          <Badge variant="outline" className="border-border text-muted-foreground" title={copy.demoBadgeTitle}>
            {copy.demoBadge}
          </Badge>
        ) : undefined
      }
      title={title}
      description={description}
      footer={footer}
    >
      {children}
    </AuthLayout>
  );
}

const inputClass = 'h-11 text-base md:text-base';

function describedBy(...ids: (string | false | undefined)[]): string | undefined {
  return ids.filter(Boolean).join(' ') || undefined;
}

interface FieldProps {
  readonly id: string;
  readonly name: FieldName;
  readonly label: string;
  readonly errors: FieldErrors;
  readonly hint?: string;
}

/** A labelled input; its hint and error are tied to it with aria-describedby, invalid → aria-invalid. */
export function TextField({ id, name, label, errors, hint, ...input }: FieldProps & Omit<ComponentProps<typeof Input>, 'id' | 'name'>) {
  const error = errors[name];
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        {...input}
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(hint && `${id}-hint`, error && `${id}-error`)}
        className={inputClass}
      />
      <FieldMessages id={id} hint={hint} error={error ? fieldErrorText[error] : undefined} />
    </Field>
  );
}

export function PasswordField({ id, name, label, errors, hint, ...input }: FieldProps & Omit<ComponentProps<typeof Input>, 'id' | 'name' | 'type'>) {
  const error = errors[name];
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <PasswordInput
        {...input}
        id={id}
        name={name}
        labels={passwordLabels}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(hint && `${id}-hint`, error && `${id}-error`)}
        className={inputClass}
      />
      <FieldMessages id={id} hint={hint} error={error ? fieldErrorText[error] : undefined} />
    </Field>
  );
}

/** Field hint and error. Not live regions: the error is read when its field gets focus (see focusFirstInvalid). */
function FieldMessages({ id, hint, error }: { id: string; hint?: string; error?: string }) {
  return (
    <>
      {hint && (
        <FieldDescription id={`${id}-hint`} className="text-caption">
          {hint}
        </FieldDescription>
      )}
      {error && (
        <p id={`${id}-error`} className="text-caption text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

/** The form's main action. While busy it stays focusable (aria-disabled), so keyboard focus is not lost. */
export function SubmitButton({ busy, label, busyLabel, variant = 'default' }: { busy: boolean; label: string; busyLabel: string; variant?: 'default' | 'outline' }) {
  return (
    <Button type="submit" size="lg" variant={variant} aria-disabled={busy || undefined} className="h-11 w-full text-base aria-disabled:opacity-70">
      {busy && <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />}
      {busy ? busyLabel : label}
    </Button>
  );
}

/** Moves focus to the first invalid field (in form order), where its error is read with it. */
export function focusFirstInvalid(form: HTMLFormElement | null, errors: FieldErrors): void {
  if (!form) return;
  const invalid = [...form.elements].find((element): element is HTMLInputElement => element instanceof HTMLInputElement && element.name in errors);
  invalid?.focus();
}

/** Reads the named text values of a form (FormData: works with what password managers filled in). */
export function readForm<K extends string>(form: HTMLFormElement, names: readonly K[]): Record<K, string> {
  const data = new FormData(form);
  return Object.fromEntries(names.map((name) => [name, String(data.get(name) ?? '')])) as Record<K, string>;
}

/**
 * DESIGN §4: an Auth form opens with focus in its first field (or the named one, e.g. the password
 * when the email is already filled in). Done once on mount — never while the user is typing.
 */
export function useInitialFocus(formRef: RefObject<HTMLFormElement | null>, name?: string): void {
  const done = useRef(false);
  useEffect(() => {
    const form = formRef.current;
    if (done.current || !form) return;
    done.current = true;
    const fields = [...form.elements].filter((element): element is HTMLInputElement => element instanceof HTMLInputElement && !element.hidden);
    (fields.find((field) => field.name === name) ?? fields[0])?.focus();
  }, [formRef, name]);
}

/** The screen left while its operation runs (Back, a link): cancel it, so it cannot land later. */
export function useCancelOnLeave(): void {
  const { useCases } = useAuthModule();
  useEffect(() => () => useCases.cancelPending(), [useCases]);
}

/** `?returnTo=` of this page, validated (no open redirect). */
export function useReturnTo(): string {
  const [params] = useSearchParams();
  return sanitizeReturnTo(params.get('returnTo'));
}

/**
 * The token of a verification / reset link: read once from the fragment into memory, then the fragment is removed
 * from the address bar and the history entry is replaced (Back never shows it again). Opening the page sends
 * nothing — the screen posts the token only when the user confirms.
 */
export function useLinkToken(): string | null {
  const location = useLocation();
  const navigate = useNavigate();
  const [link, setLink] = useState(() => ({ hash: location.hash, token: readLinkToken(location.hash) }));
  // Another link opened in this very tab (a same-document fragment change) replaces the token in memory — adjusted
  // while rendering, not in an effect (no render with the old token).
  if (location.hash !== '' && location.hash !== link.hash) setLink({ hash: location.hash, token: readLinkToken(location.hash) });
  useEffect(() => {
    if (location.hash !== '') void navigate({ pathname: location.pathname, search: location.search }, { replace: true });
  }, [location.hash, location.pathname, location.search, navigate]);
  return link.token;
}

/** While the session is being restored nothing is decided yet: render nothing (no flash of a form). */
function Restoring() {
  return (
    <output className="grid min-h-dvh place-items-center bg-background">
      <span className="sr-only">{copy.restoring}</span>
    </output>
  );
}

/** The session could not be read (the API answered 503 or is unreachable): not a guest — say so, offer a retry. */
export function SessionUnavailable() {
  const { useCases } = useAuthModule();
  const retrying = useAuthState((state) => state.operation === 'restore');
  return (
    <AuthPage
      title={copy.unavailable.title}
      description={copy.unavailable.description}
      footer={
        <AuthLink to="/" className="self-start">
          {copy.backHome}
        </AuthLink>
      }
    >
      <output aria-live="polite" className="sr-only">
        {retrying ? copy.unavailable.retrying : ''}
      </output>
      <Button
        type="button"
        size="lg"
        aria-disabled={retrying || undefined}
        className="h-11 w-full text-base aria-disabled:opacity-70"
        onClick={() => {
          if (!retrying) void useCases.restoreSession();
        }}
      >
        {retrying && <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />}
        {retrying ? copy.unavailable.retrying : copy.unavailable.retry}
      </Button>
    </AuthPage>
  );
}

/** `/verify`, keeping `returnTo` — where an unverified account session belongs (sign-out and a new mail only). */
function useVerifyPath(): string {
  const returnTo = useReturnTo();
  return returnTo === '/' ? '/verify' : `/verify?${new URLSearchParams({ returnTo }).toString()}`;
}

/**
 * Auth forms are for guests. A signed-in user who lands here (Back, a bookmark) — or who has just
 * signed in on this very form — is sent on to `returnTo`. This is the ONLY place that redirects after
 * signing in: the forms just call their use case. An unverified account session is sent to `/verify`
 * (unless this is it); a session that could not be read is not taken for a guest.
 */
export function GuestOnly({ children, allowUnverified = false }: { children: ReactNode; allowUnverified?: boolean }) {
  const status = useAuthState((state) => state.status);
  const returnTo = useReturnTo();
  const verifyPath = useVerifyPath();
  if (status === 'restoring') return <Restoring />;
  if (status === 'unavailable') return <SessionUnavailable />;
  if (status === 'authenticated') return <Navigate to={returnTo} replace />;
  if (status === 'unverified' && !allowUnverified) return <Navigate to={verifyPath} replace />;
  return children;
}

/**
 * The account page needs a session. A guest who opens it is sent to sign in and brought back
 * afterwards; a session that ENDS on the page (Вийти, expiry, revoked elsewhere) goes Home instead — Home is
 * open to guests, and asking to sign in again right after signing out would be absurd. An unverified account
 * session goes to `/verify`; a session that could not be read gets the retry screen, never the sign-in form.
 */
export function RequireSession({ children, path }: { children: ReactNode; path: string }) {
  const status = useAuthState((state) => state.status);
  const [hadSession, setHadSession] = useState(false);
  if (status === 'authenticated' && !hadSession) setHadSession(true);
  if (status === 'restoring') return <Restoring />;
  if (status === 'unavailable') return <SessionUnavailable />;
  if (status === 'unverified') return <Navigate to={`/verify?${new URLSearchParams({ returnTo: path }).toString()}`} replace />;
  if (status === 'guest') {
    return <Navigate to={hadSession ? '/' : `/login?${new URLSearchParams({ returnTo: path }).toString()}`} replace />;
  }
  return children;
}
