// VIOLATION modules-not-to-app (F3a): an adapter imports the composition root.
import { app } from '../../../../app/composition/create-app';
export const createChatHttpApi = () => ({ send: () => app });
