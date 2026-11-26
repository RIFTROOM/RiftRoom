// VIOLATION web-react-only-in-app-and-presentation (L8): adapters are framework-free.
import { createContext } from 'react';
export const leaked = createContext;
