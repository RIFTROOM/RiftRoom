import type { RiftroomApp } from '../app/composition/create-app';

/**
 * How many components follow the tab's player right now. Call it before the app is rendered: it counts what goes through
 * the port the interface gets.
 */
export function probePlayer(app: RiftroomApp) {
  const player = app.dependencies.music.player as { -readonly [Key in keyof typeof app.dependencies.music.player]: (typeof app.dependencies.music.player)[Key] };
  const subscribe = player.subscribe.bind(player);
  const live = new Set<symbol>();
  player.subscribe = (listener) => {
    const id = Symbol('subscription');
    live.add(id);
    const unsubscribe = subscribe(listener);
    return () => {
      live.delete(id);
      unsubscribe();
    };
  };
  return { subscribers: () => live.size };
}
