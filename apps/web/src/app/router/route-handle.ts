/** Static metadata of a route (read with useMatches). */
export interface RouteHandle {
  /** Document title ("<title> · RIFTROOM"). */
  title: string;
  /** Screen-reader announcement after navigating here; defaults to "Сторінка: <title>". */
  announcement?: string;
  /**
   * Routes with the same key are one surface (e.g. `/chat` and `/chat/:id`): moving between them
   * neither moves focus nor re-announces. Defaults to the route id.
   */
  surface?: string;
  /**
   * Routes in one focus scope manage focus themselves (the Workspace moves focus to the module that
   * moved); RootRoute moves focus to `<main>` only when the scope changes. Defaults to `surface`.
   */
  focusScope?: string;
}

export function isRouteHandle(value: unknown): value is RouteHandle {
  return typeof value === 'object' && value !== null && typeof (value as RouteHandle).title === 'string';
}
