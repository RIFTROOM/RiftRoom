// ALLOWED (B8): MailModule lives in platform/mail and uses the transport built there.
import { transport } from './mail-transport.js';
export const MailModule = { transport };
