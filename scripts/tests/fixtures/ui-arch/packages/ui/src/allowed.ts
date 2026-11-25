// Allowed: React, Radix primitives and Tailwind utilities.
import { createElement } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { clsx } from 'clsx';
export const allowed = [createElement, Slot, clsx];
