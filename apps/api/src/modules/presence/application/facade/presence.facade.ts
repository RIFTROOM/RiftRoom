/** The public API of `presence` for other backend modules (ARCHITECTURE §5: PresenceFacade.isOnline(ids)). */
export interface PresenceFacade {
  /** Online status of each of these accounts (an account within its offline grace period is still online). */
  isOnline(userIds: readonly string[]): Promise<ReadonlyMap<string, boolean>>;
}

export const PRESENCE_FACADE = Symbol('PresenceFacade');
