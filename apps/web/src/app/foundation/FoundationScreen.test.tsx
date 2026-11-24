import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FoundationScreen } from './FoundationScreen';

afterEach(cleanup);

describe('FoundationScreen', () => {
  it('renders the RIFTROOM title and the development foundation label', () => {
    render(<FoundationScreen checkApiHealth={() => new Promise(() => {})} />);

    expect(screen.getByRole('heading', { level: 1, name: 'RIFTROOM' })).toBeTruthy();
    expect(screen.getByText(/Development foundation/)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('API: перевірка…');
  });

  it('shows the API as available when the health check succeeds', async () => {
    render(<FoundationScreen checkApiHealth={async () => ({ status: 'ok', service: 'riftroom-api' })} />);

    expect(await screen.findByText('API: доступний (riftroom-api)')).toBeTruthy();
  });

  it('shows the API as unavailable when the health check fails', async () => {
    render(
      <FoundationScreen
        checkApiHealth={async () => {
          throw new Error('connection refused');
        }}
      />,
    );

    expect(await screen.findByText('API: недоступний')).toBeTruthy();
  });
});
