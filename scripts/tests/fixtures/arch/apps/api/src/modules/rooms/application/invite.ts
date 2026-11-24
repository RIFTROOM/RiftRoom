// VIOLATION api-no-deep-module-imports (B1): deep import into another backend module.
import { areFriends } from '../../social/application/are-friends';
// Allowed: public index.ts of the social module.
import { areFriends as publicAreFriends } from '../../social/index';
export const canInvite = (a: string, b: string) => areFriends(a, b) && publicAreFriends(a, b);
