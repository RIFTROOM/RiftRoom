import { render, screen } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { describe, expect, it, vi } from 'vitest';
import { AppErrorBoundary } from '../errors/AppErrorBoundary';
import { RouteErrorScreen } from './RouteErrorScreen';

function Boom(): never {
  throw new Error('render failed');
}

describe('error boundaries', () => {
  it('a failing lazy screen (e.g. a chunk that cannot load) shows a recoverable error, not a blank page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const router = createMemoryRouter([
      {
        path: '/',
        ErrorBoundary: RouteErrorScreen,
        lazy: { Component: () => Promise.reject(new Error('Failed to fetch dynamically imported module')) },
      },
    ]);
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Щось пішло не так' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Перезавантажити' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'На головну' })).toBeTruthy();
  });

  it('a thrown 404 response renders Not Found', async () => {
    const router = createMemoryRouter([
      {
        path: '/',
        ErrorBoundary: RouteErrorScreen,
        loader: () => {
          throw new Response('missing', { status: 404 });
        },
        Component: () => null,
      },
    ]);
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Сторінку не знайдено' })).toBeTruthy();
  });

  it('AppErrorBoundary catches errors outside the router and reports them', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onError = vi.fn();
    render(
      <AppErrorBoundary onError={onError}>
        <Boom />
      </AppErrorBoundary>,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'RIFTROOM не вдалося запустити' })).toBeTruthy();
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
