import { createContext, use } from 'react';
import type { MusicModuleApi } from '../application/music-api';

export const MusicContext = createContext<MusicModuleApi | null>(null);

export function useMusicModule(): MusicModuleApi {
  const value = use(MusicContext);
  if (!value) throw new Error('RIFTROOM: Music is rendered outside <MusicProvider>.');
  return value;
}
