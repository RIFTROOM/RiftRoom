import type { AppServices } from './composition/create-app';
import { FoundationScreen } from './foundation/FoundationScreen';

export function App({ services }: { services: AppServices }) {
  return <FoundationScreen checkApiHealth={services.checkApiHealth} />;
}
