// VIOLATION web-demo-adapters-not-to-app-or-network (F9b): a demo adapter reaching the app shell.
import { appConfig } from '../../../../app/composition/app-config';
export const leaked = appConfig;
