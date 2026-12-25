/** Shown while the first lazy screen loads: the backdrop alone, no flash of other content. */
export function RouteFallback() {
  return (
    <output className="grid min-h-dvh place-items-center">
      <span className="sr-only">Завантаження RIFTROOM…</span>
    </output>
  );
}
