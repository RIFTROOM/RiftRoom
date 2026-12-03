// ALLOWED: a use case depends on the ORM-neutral UnitOfWork contract only.
import type { UnitOfWork } from '../../../shared/unit-of-work.js';
export const createRoom = (uow: UnitOfWork) => uow.run(async () => 'created');
