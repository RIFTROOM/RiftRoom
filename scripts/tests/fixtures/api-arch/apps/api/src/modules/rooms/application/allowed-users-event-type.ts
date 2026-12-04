// ALLOWED (B2): application code takes an event type of another module — type-only.
import type { UserRegistered } from '../../users/index';
export type OnUserRegistered = (event: UserRegistered) => void;
