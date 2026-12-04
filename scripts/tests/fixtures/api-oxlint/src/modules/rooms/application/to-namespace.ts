// VIOLATION L5 (oxlint no-restricted-imports): a namespace import would reach every name.
import * as common from '@nestjs/common';

export const nest = common;
