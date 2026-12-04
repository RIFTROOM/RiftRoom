// VIOLATION web-react-only-in-app-and-presentation (L8): the platform layer is framework-free.
import { useState } from 'react';
export const leaked = useState;
