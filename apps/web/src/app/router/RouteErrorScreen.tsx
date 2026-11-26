import { useEffect } from 'react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { Button } from '@riftroom/ui';
import { StatusScreen } from '../screens/status/StatusScreen';
import { NotFoundContent } from '../screens/status/NotFoundScreen';

/**
 * Error boundary of the route tree: a thrown 404 shows Not Found; anything else (a failed lazy
 * chunk, a render error) shows a recoverable error screen instead of a blank page.
 */
export function RouteErrorScreen() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  // The error element replaces RootRoute, so it owns the document title.
  useEffect(() => {
    document.title = `${notFound ? 'Сторінку не знайдено' : 'Помилка'} · RIFTROOM`;
  }, [notFound]);
  if (notFound) return <NotFoundContent />;
  return (
    <StatusScreen
      title="Щось пішло не так"
      description="Не вдалося відкрити цю сторінку. Спробуйте перезавантажити її — ваші дані не постраждали."
      actions={
        <>
          <Button type="button" onClick={() => window.location.reload()}>
            Перезавантажити
          </Button>
          <Button asChild variant="ghost">
            <Link to="/">На головну</Link>
          </Button>
        </>
      }
    />
  );
}
