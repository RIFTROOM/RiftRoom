import type { ReactNode } from 'react';
import type { SocialModuleApi } from '../application/social-api';
import { SocialContext } from './context';

/** Hands the Social module instance (created by the composition root) to its views. Creates nothing. */
export function SocialProvider({ value, children }: { value: SocialModuleApi; children: ReactNode }) {
  return <SocialContext value={value}>{children}</SocialContext>;
}
