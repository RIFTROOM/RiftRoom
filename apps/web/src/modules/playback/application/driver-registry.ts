import type { DriverFactories, PlaybackDriver } from './ports/playback-driver.port';

/** The drivers this app has, by provider. Each is created once — at the first load, never for a tab that plays nothing. */
export class DriverRegistry {
  private readonly created = new Map<string, PlaybackDriver>();

  constructor(private readonly factories: DriverFactories) {}

  /** null — this app cannot play the provider's tracks. */
  get(provider: string): PlaybackDriver | null {
    const existing = this.created.get(provider);
    if (existing) return existing;
    if (!Object.hasOwn(this.factories, provider)) return null;
    const driver = this.factories[provider]!();
    this.created.set(provider, driver);
    return driver;
  }

  /** Every driver gets the user's click: which provider it will be is known only after the resolver has answered. */
  prime(): void {
    for (const provider of Object.keys(this.factories)) this.get(provider)?.prime();
  }

  dispose(): void {
    for (const driver of this.created.values()) driver.dispose();
    this.created.clear();
  }
}
