/** A floating translucent widget over the backdrop: the sidebar, the player, the context panel, the phone's tabs (DESIGN D-18). */
export const glassWidget =
  'rounded-(--glass-radius) border border-glass-widget-line bg-glass-widget shadow-(--glass-shadow) backdrop-blur-(--glass-blur) backdrop-saturate-116';

/** A panel in the page itself: a post, a conversation. No blur of its own — it lies on a picture that is blurred already. */
export const glassPanel = 'rounded-(--glass-radius) border border-glass-widget-line bg-surface-1';

/** The name of a page: the same size and weight in every section. */
export const pageTitle = 'text-[34px] leading-[1.12] font-bold tracking-[-0.04em] @max-app-phone/app:text-[28px]';
