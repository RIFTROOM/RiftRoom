import type { ReactNode } from 'react';
import type { MusicModuleApi } from '../application/music-api';
import { MusicContext } from './context';

/** Hands the Music module instance (created by the composition root) to its views. Creates nothing. */
export function MusicProvider({ value, children }: { value: MusicModuleApi; children: ReactNode }) {
  return <MusicContext value={value}>{children}</MusicContext>;
}
