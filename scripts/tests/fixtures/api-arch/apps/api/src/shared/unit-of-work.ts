// ALLOWED: the ORM-neutral UnitOfWork contract of the API shared kernel.
export interface UnitOfWork {
  run<T>(work: () => Promise<T>): Promise<T>;
}
