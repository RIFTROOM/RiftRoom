import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '@riftroom/ui';
import { StatusScreen } from '../screens/status/StatusScreen';

interface State {
  failed: boolean;
}

/**
 * Last line of defence above the router (route errors are handled by RouteErrorScreen). Works
 * without router context, so the actions are plain buttons and links.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode; onError?: (error: unknown, info: ErrorInfo) => void }, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    this.props.onError?.(error, info);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <StatusScreen
        title="RIFTROOM не вдалося запустити"
        description="Сталася неочікувана помилка. Перезавантажте сторінку."
        actions={
          <Button type="button" onClick={() => window.location.reload()}>
            Перезавантажити
          </Button>
        }
      />
    );
  }
}
