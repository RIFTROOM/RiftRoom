/** Shown while the first lazy screen loads: the same black space, no flash of other content. */
export function RouteFallback() {
  return (
    <output className="grid min-h-dvh place-items-center bg-background">
      <span className="sr-only">Завантаження RIFTROOM…</span>
    </output>
  );
}
