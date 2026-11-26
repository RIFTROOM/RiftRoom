// VIOLATION web-application-npm-allowlist (L4): application code with an arbitrary npm package.
import debounce from 'lodash';
export const leaked = debounce;
