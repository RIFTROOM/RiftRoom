// VIOLATION web-react-only-in-app-and-presentation (L8): application uses zustand/vanilla, not the React hook.
import { create } from 'zustand';
export const leaked = create;
