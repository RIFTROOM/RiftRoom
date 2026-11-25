// VIOLATION web-react-only-in-app-and-presentation (L8): use cases never touch the router.
import { useNavigate } from 'react-router';
export const leaked = useNavigate;
