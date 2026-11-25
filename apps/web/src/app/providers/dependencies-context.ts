import { createContext, use } from 'react';
import type { AppDependencies } from '../composition/dependencies';

export const DependenciesContext = createContext<AppDependencies | null>(null);

/** The dependencies assembled by `createApp`. Only `app/**` (and later `presentation/**`) use it. */
export function useAppDependencies(): AppDependencies {
  const dependencies = use(DependenciesContext);
  if (!dependencies) throw new Error('RIFTROOM: useAppDependencies() is used outside <AppProviders>.');
  return dependencies;
}
