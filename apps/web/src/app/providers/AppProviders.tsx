import type { ReactNode } from 'react';
import type { AppDependencies } from '../composition/dependencies';
import { DependenciesContext } from './dependencies-context';

/**
 * React-side providers of the app. They only expose what the composition root created; they never
 * create services themselves, so a re-mount cannot duplicate a client or a store. Stage 4 PR B+
 * adds module providers (and QueryClient) here.
 */
export function AppProviders({ dependencies, children }: { dependencies: AppDependencies; children: ReactNode }) {
  return <DependenciesContext value={dependencies}>{children}</DependenciesContext>;
}
