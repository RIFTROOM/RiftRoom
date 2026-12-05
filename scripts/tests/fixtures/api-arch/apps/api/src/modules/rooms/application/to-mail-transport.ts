// VIOLATION api-mail-module-only-from-mail-or-infrastructure (B8): a use case sends mail through its own port.
import { transport } from '../../../platform/mail/mail-transport.js';
export const useCase = { transport };
