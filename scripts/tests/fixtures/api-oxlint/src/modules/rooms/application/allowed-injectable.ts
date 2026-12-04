// ALLOWED (L5): a use case takes Injectable and Inject from @nestjs/common.
import { Inject, Injectable } from '@nestjs/common';

export const decorators = [Inject, Injectable];
