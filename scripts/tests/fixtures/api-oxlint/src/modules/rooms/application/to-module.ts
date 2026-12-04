// VIOLATION L5 (oxlint no-restricted-imports): Module is not for application code.
import { Injectable, Module } from '@nestjs/common';

export const decorators = [Injectable, Module];
