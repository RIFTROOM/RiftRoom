// VIOLATION web-react-only-in-app-and-presentation (L8): the frontend shared kernel has no React.
import { useMemo } from 'react';
export const leaked = useMemo;
