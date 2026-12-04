// ALLOWED (L5): application code may use @nestjs/common (Injectable / Inject — the names are oxlint's part)
// and @riftroom/contracts.
import { Inject, Injectable } from '@nestjs/common';
import type { RoomId } from '@riftroom/contracts';
export const decorators = [Inject, Injectable];
export type Id = RoomId;
