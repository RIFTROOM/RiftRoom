import { Link, useLocation } from 'react-router';
import { Button } from '@riftroom/ui';
import { StatusScreen } from './StatusScreen';

export function NotFoundContent() {
  const { pathname } = useLocation();
  return (
    <StatusScreen
      title="Сторінку не знайдено"
      description={
        <>
          Адреси <code className="font-mono text-foreground break-all">{pathname}</code> у RIFTROOM немає. Можливо, посилання застаріло.
        </>
      }
      actions={
        <Button asChild>
          <Link to="/">До робочого простору</Link>
        </Button>
      }
    />
  );
}

/** Route `*`. */
export function NotFoundScreen() {
  return <NotFoundContent />;
}
