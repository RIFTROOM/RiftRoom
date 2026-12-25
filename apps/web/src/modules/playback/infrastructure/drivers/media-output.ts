/** Where the sound of a driver's media element goes. */
export interface MediaOutput {
  /** The driver has created its element. */
  attach(element: HTMLMediaElement): void;
  /** Called synchronously inside a user's click and before every start of the sound. */
  wake(): void;
  /** 0…1. */
  setVolume(volume: number): void;
  /** The element is gone. */
  detach(): void;
}

/** Straight to the speakers: the element's own volume. */
export function createPlainOutput(): MediaOutput {
  let element: HTMLMediaElement | null = null;
  return {
    attach: (next) => void (element = next),
    wake: () => undefined,
    setVolume(volume) {
      if (element) element.volume = volume;
    },
    detach: () => void (element = null),
  };
}
