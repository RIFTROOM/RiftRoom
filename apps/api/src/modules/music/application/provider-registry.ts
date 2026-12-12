import { Inject, Injectable } from '@nestjs/common';
import { MUSIC_PROVIDERS, type MusicProvider } from './ports/music-provider.port.js';

/** The active providers, by id (ADR-0004 §3). Which ones are active is decided by the configuration, once. */
@Injectable()
export class ProviderRegistry {
  private readonly byId: ReadonlyMap<string, MusicProvider>;

  constructor(@Inject(MUSIC_PROVIDERS) providers: readonly MusicProvider[]) {
    const byId = new Map(providers.map((provider) => [provider.id, provider]));
    if (byId.size !== providers.length) throw new Error('Two music providers have the same id');
    this.byId = byId;
  }

  active(): readonly MusicProvider[] {
    return [...this.byId.values()];
  }

  /** undefined — unknown, or not active in this process: its tracks are then not available. */
  get(id: string): MusicProvider | undefined {
    return this.byId.get(id);
  }
}
