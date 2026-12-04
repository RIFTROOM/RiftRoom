// Violation: a client type of users.UserProfile (not of users.User — the longest model name wins).
import type { Prisma } from '../../../platform/database/generated/prisma/client.js';

export type ProfileFilter = Prisma.UserProfileWhereInput;
