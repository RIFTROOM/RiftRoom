// ALLOWED (B5): a module's infrastructure activates the database by importing DatabaseModule.
import { DatabaseModule } from '../../../platform/database/database.module.js';
export const RoomsPersistenceModule = { imports: [DatabaseModule] };
