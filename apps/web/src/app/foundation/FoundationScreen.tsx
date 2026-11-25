import { useEffect, useState } from 'react';
import type { HealthResponse } from '@riftroom/contracts';
import { Activity, Badge, Rift, Card, CardContent, CardDescription, CardHeader, CardTitle, CircleAlert, CircleCheck, Separator } from '@riftroom/ui';

type ApiState = { kind: 'checking' } | { kind: 'ok'; service: string } | { kind: 'unavailable' };

/**
 * Temporary screen proving that the web app builds, renders @riftroom/ui with Tailwind tokens and reaches the API.
 * It is replaced by the Auth screens and Dynamic Workspace in later stages.
 */
export function FoundationScreen({ checkApiHealth }: { checkApiHealth: () => Promise<HealthResponse> }) {
  const [api, setApi] = useState<ApiState>({ kind: 'checking' });

  useEffect(() => {
    let cancelled = false;
    checkApiHealth().then(
      (health) => !cancelled && setApi({ kind: 'ok', service: health.service }),
      () => !cancelled && setApi({ kind: 'unavailable' }),
    );
    return () => {
      cancelled = true;
    };
  }, [checkApiHealth]);

  const StatusIcon = api.kind === 'ok' ? CircleCheck : api.kind === 'unavailable' ? CircleAlert : Activity;

  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-8 p-4">
      <Rift variant="compact" />
      <Card className="w-full max-w-sm text-center">
        <CardHeader>
          <CardTitle>
            <h1 className="text-4xl font-semibold tracking-[0.2em]">RIFTROOM</h1>
          </CardTitle>
          <CardDescription>Development foundation · UI tooling</CardDescription>
        </CardHeader>
        <Separator />
        <CardContent className="flex justify-center">
          <Badge variant={api.kind === 'unavailable' ? 'destructive' : api.kind === 'ok' ? 'default' : 'secondary'}>
            <StatusIcon aria-hidden="true" />
            <output className="contents">
              {api.kind === 'checking' && 'API: перевірка…'}
              {api.kind === 'ok' && `API: доступний (${api.service})`}
              {api.kind === 'unavailable' && 'API: недоступний'}
            </output>
          </Badge>
        </CardContent>
      </Card>
    </main>
  );
}
