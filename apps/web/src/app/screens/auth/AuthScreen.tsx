import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Button, Card, CardContent, CardDescription, CardFooter, CardHeader, Rift } from '@riftroom/ui';

/**
 * Shared presentation of the temporary Auth screens (Stage 4 PR A): compact Rift, a card with the
 * form, links between the screens. Submitting does not sign anyone in — the full Auth UX with a
 * fake AuthApiPort is Stage 4.6; until then the screen says so instead of pretending.
 */
export function AuthScreen({
  title,
  description,
  submitLabel,
  children,
  footer,
}: {
  title: string;
  description: string;
  submitLabel: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  const headingId = useId();
  const [submitted, setSubmitted] = useState(false);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitted(true);
  };

  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-8 bg-background px-4 py-10">
      <Link to="/" aria-label="RIFTROOM — до робочого простору" className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
        <Rift variant="compact" />
      </Link>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <h1 id={headingId} className="text-title font-semibold text-foreground">
            {title}
          </h1>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent>
          <form aria-labelledby={headingId} className="grid gap-5" onSubmit={onSubmit}>
            {children}
            <Button type="submit" className="w-full">
              {submitLabel}
            </Button>
            <output className="text-caption text-muted-foreground empty:hidden">
              {submitted ? 'Це попередній перегляд екрана: обліковий запис ще не підключено.' : ''}
            </output>
          </form>
        </CardContent>
        <CardFooter className="flex-col items-start gap-2 text-caption text-muted-foreground">{footer}</CardFooter>
      </Card>
    </main>
  );
}

export function AuthLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="text-foreground underline decoration-border-strong underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background">
      {children}
    </Link>
  );
}
