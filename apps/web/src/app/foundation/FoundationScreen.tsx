import { useEffect, useState } from 'react';
import type { HealthResponse } from '@riftroom/contracts';

type ApiState = { kind: 'checking' } | { kind: 'ok'; service: string } | { kind: 'unavailable' };

/**
 * Temporary Stage 1 screen proving that the web app builds, renders and reaches the API.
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

  return (
    <main className="foundation">
      <h1>RIFTROOM</h1>
      <p className="foundation__stage">Development foundation · Stage 1</p>
      <output className={`foundation__api foundation__api--${api.kind}`}>
        {api.kind === 'checking' && 'API: перевірка…'}
        {api.kind === 'ok' && `API: доступний (${api.service})`}
        {api.kind === 'unavailable' && 'API: недоступний'}
      </output>
    </main>
  );
}
