import { createContext, use } from 'react';
import type { SocialModuleApi } from '../application/social-api';

export const SocialContext = createContext<SocialModuleApi | null>(null);

export function useSocialModule(): SocialModuleApi {
  const value = use(SocialContext);
  if (!value) throw new Error('RIFTROOM: the Feed is rendered outside <SocialProvider>.');
  return value;
}
