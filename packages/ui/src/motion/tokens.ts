// JS mirror of the motion tokens in src/tokens/tokens.css (DESIGN §2.5).
// motion/react expects seconds and cubic-bezier tuples; a unit test keeps both sources equal.
export const durations = {
  fast: 0.12,
  base: 0.2,
  layout: 0.32,
  page: 0.38,
} as const;

export const easings = {
  out: [0.22, 1, 0.36, 1],
  inOut: [0.65, 0, 0.35, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;

export const transitions = {
  fast: { duration: durations.fast, ease: easings.out },
  base: { duration: durations.base, ease: easings.out },
  layout: { duration: durations.layout, ease: easings.inOut },
} as const;
