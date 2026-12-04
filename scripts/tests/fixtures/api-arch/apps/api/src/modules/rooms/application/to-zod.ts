// VIOLATION api-application-npm-allowlist (L5): input validation is the inbound adapter's job (contracts).
import { z } from 'zod';
export const schema = z.string();
