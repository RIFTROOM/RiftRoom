import type { ReactNode } from 'react';
import { MotionConfig } from 'motion/react';
import { transitions } from './tokens';

/**
 * App-wide defaults for motion/react: RIFTROOM timing tokens and respect for
 * prefers-reduced-motion (DESIGN §2.5). Layout animation of the Workspace (FLIP vs
 * View Transitions, ADR-0003 §3) is decided later; this only prepares the ground.
 */
export function RiftMotionConfig({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={transitions.base}>
      {children}
    </MotionConfig>
  );
}
